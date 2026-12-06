"""Tools of the analyst agent.

Plan = Workflow 1.0 document + run bindings, kept in graph state:
    {"id", "title", "document", "input_values": {"s.t.param": value},
     "source": {...} | None,
     "calls": {"s.t": {"status": pending|succeeded|failed|skipped,
                       "reason"?, "step_id"?}},
     "custom": [{"id", "purpose", "status", "step_id"}],
     "mode": "static" | "adaptive" | "agent", "reported"?: bool}
A static plan (a registered workflow with no conditional call) runs as
written in one executor SINGLE execution: no revised args, no custom code,
no second run, and no report when it fails. An adaptive one runs in the
session's MULTI kernel, the agent deciding its conditional calls.
Execution = the session's executor MULTI execution (one kernel, one
notebook):
    {"id", "version", "next_sequence", "alive": bool,
     "steps": {step_id: label}}

Every executor mutation uses an idempotency key derived from
(run_id, tool_call_id), so when LangGraph replays a tool after an interrupt
or a pod crash the executor returns the same receipt.
"""

import asyncio
import hashlib
import json
import logging
import re
from typing import Any, TypeGuard

from langchain.tools import ToolRuntime, tool
from langchain_core.messages import HumanMessage, ToolMessage
from langgraph.types import Command, interrupt

from src.dtest.agent import plan_format
from src.dtest.agent.codegen import (
    CUSTOM_SKILL,
    SETUP,
    SETUP_TOOL,
    custom_step_code,
    observable,
    parse_observations,
    setup_step,
    tool_step_code,
)
from src.dtest.agent.context import AnalysisState, RunContext
from src.dtest.agent.llm import chat_model
from src.dtest.agent.reporter import collect_evidence, generate_report
from src.dtest.core.assets import SkillCatalog, ToolCatalog
from src.dtest.core.db import new_id
from src.dtest.core.executor.client import ExecutorError, Identity
from src.dtest.core.executor.sources import SourceOwner, file_name
from src.dtest.core.notebook_links import lab_url
from src.dtest.core.services import TOOL_EFFECTS
from src.dtest.core.workflows import spec
from src.dtest.core.workflows.service import WorkflowError
from src.dtest.core.workflows.view import call_views

log = logging.getLogger(__name__)

Runtime = ToolRuntime[RunContext, AnalysisState]
# agent tools that send an executor operation (one folder each)
EXECUTION_TOOLS = ("run_plan", "run_custom_code")


CONDITIONAL_HELP = (
    "\n\n## 조건부 호출에 의존한 호출을 고치는 법\n"
    "조건부 호출은 생략될 수 있어 그 출력을 항상 실행 호출의 입력으로 쓸 수 "
    "없습니다. 입력을 조건부 호출 앞의 출력으로 바꾸면 조건부 호출의 결과가 "
    "반영되지 않으니, 그 항상 실행 호출을 계획에서 빼고 조건부 호출까지만 "
    "제안하세요. 뒤의 분석은 조건부 호출을 실행한 결과를 본 뒤 "
    "`run_custom_code`로 이어서 합니다."
)


def _reply(
    runtime: Runtime,
    content: str,
    failed: bool = False,
    figures: list[list[str]] | None = None,
    **update: Any,
) -> Command:
    """failed: the result is an error (a failed execution), so the
    failure limit counts it. figures: [label, path] of the steps' images,
    kept on the message (artifact) for a vision analyst
    (agent.middleware.persona); the model never sees the artifact itself.
    """
    return Command(
        update={
            **update,
            "messages": [
                ToolMessage(
                    content,
                    tool_call_id=runtime.tool_call_id,
                    status="error" if failed else "success",
                    artifact={"figures": figures} if figures else None,
                )
            ],
        }
    )


def _approved(plan: dict[str, Any] | None) -> TypeGuard[dict[str, Any]]:
    """A plan the user approved (custom code alone leaves one without it)."""
    return bool(plan and plan.get("document"))


def plan_mode(source: dict[str, Any] | None, document: dict) -> str:
    """static/adaptive for a registered workflow, agent for a new plan."""
    return spec.execution_mode(document) if source else "agent"


def _static(plan: dict[str, Any] | None) -> TypeGuard[dict[str, Any]]:
    return plan is not None and plan.get("mode") == "static"


STATIC_FAILED = (
    "등록된 static 워크플로우는 정의된 그대로 한 번만 실행되고, 실패하면 "
    "그대로 실패로 끝납니다. 인자 수정, 재실행, 코드 추가, 리포트 작성은 "
    "하지 마세요. 실패한 호출과 오류를 근거로 원인을 사용자에게 설명한 뒤 "
    "finish_analysis로 마치세요."
)


def _owner(runtime: Runtime) -> SourceOwner:
    ctx = runtime.context
    return SourceOwner(
        ctx.user_id,
        ctx.project_id,
        ctx.session_id,
        ctx.run_id,
    )


def _who(
    runtime: Runtime, execution: dict[str, Any] | None = None
) -> Identity:
    """The executor identity of this run's calls.

    An execution answers only to the user who opened it, so calls on an
    existing execution go as its opener (another member of a shared
    project may continue the session).
    """
    ctx = runtime.context
    return Identity(
        user_id=(execution or {}).get("user_id") or ctx.user_id,
        project_id=ctx.project_id,
        session_id=ctx.session_id,
    )


def _source_folder(runtime: Runtime, tool: str) -> str:
    """This executor operation's folder: "<NN>-<tool>" by turn order.

    NN counts the execution tool calls of this turn up to this one, read
    from the checkpointed messages, so a re-run gets the same folder.
    """
    messages = runtime.state.get("messages", [])
    start = next(
        (
            i
            for i, m in enumerate(messages)
            if isinstance(m, HumanMessage) and m.id == runtime.context.run_id
        ),
        0,
    )
    number = 0
    for message in messages[start:]:
        for call in getattr(message, "tool_calls", None) or []:
            if call["name"] in EXECUTION_TOOLS:
                number += 1
            if call["id"] == runtime.tool_call_id:
                return _owner(runtime).folder(number, tool)
    return _owner(runtime).folder(number + 1, tool)


async def _claim_folder(runtime: Runtime, tool: str) -> str:
    """``_source_folder``, made unique within the run.

    Summarizing mid-turn can drop this turn's user message, and the count
    then starts over: a later call would get an earlier call's folder and,
    the files being write-once, run that call's code. Each folder is
    claimed in the store by the tool call that took it first; a call that
    finds it taken moves on to the next number. A re-run of the same call
    gets the folder it claimed (``_once``).
    """

    async def claim() -> str:
        store = runtime.store
        assert store is not None, "the agent graph is compiled with a store"
        namespace = (TOOL_EFFECTS, runtime.context.run_id)
        folder = _source_folder(runtime, tool)
        number = int(folder.rsplit("/", 1)[1].split("-", 1)[0])
        while True:
            key = f"folder:{folder}"
            item = await store.aget(namespace, key)
            if item is None:
                await store.aput(
                    namespace,
                    key,
                    {"tool_call_id": runtime.tool_call_id},
                    index=False,
                )
                return folder
            if item.value.get("tool_call_id") == runtime.tool_call_id:
                return folder
            number += 1
            folder = _owner(runtime).folder(number, tool)

    return await _once(runtime, f"folder:{tool}", claim)


def _key(runtime: Runtime, suffix: str) -> str:
    return f"{runtime.context.run_id}:{runtime.tool_call_id}:{suffix}"


# --- catalog -----------------------------------------------------------------


@tool
async def read_skill(name: str, runtime: Runtime) -> str:
    """Read an analysis skill: what it is for, its tools and when each tool
    runs (always/conditional), with one summary line per tool."""
    services = runtime.context.services
    skill = services.skills("analysis").skills.get(name)
    if skill is None:
        return f"'{name}' skill이 없습니다."
    tools = services.tool_catalog()
    summaries = "\n".join(
        tools.summary(t.tool)
        if t.tool in tools.tools
        else f"- `{t.tool}`: (사용 불가) {tools.missing(t.tool)}"
        for t in skill.tools
    )
    return (
        f"{skill.body}\n\n## Tools\n\n{summaries}\n\n"
        "계획에 쓸 tool은 read_tool로 파라미터와 설명을 확인하세요."
    )


@tool
async def read_tool(names: list[str], runtime: Runtime) -> str:
    """Read tools' signatures, outputs and docstrings (several at once)."""
    tools = runtime.context.services.tool_catalog()
    return "\n\n".join(
        f"### {name}\n{tools.describe(name)}"
        if name in tools.tools
        else f"### {name}\n{tools.missing(name)}"
        for name in names
    )


@tool
async def search_tools(query: str, runtime: Runtime) -> str:
    """Find tools whose name or docstring mentions the query words."""
    words = [w.lower() for w in query.split() if w]
    tools = runtime.context.services.tool_catalog().tools.values()
    hits = [
        t
        for t in tools
        if any(w in f"{t.name} {t.docstring}".lower() for w in words)
    ]
    lines = []
    for t in hits:
        summary = t.docstring.splitlines()[0] if t.docstring else ""
        lines.append(f"- {t.name} ({t.category}): {summary}")
    return "\n".join(lines) or "없음"


def _recommend(runtime: Runtime) -> dict[str, Any]:
    """This run's search results and rejection (state ``recommend``)."""
    found = runtime.state.get("recommend") or {}
    if found.get("run_id") != runtime.context.run_id:
        return {"run_id": runtime.context.run_id, "similarity": {}}
    return found


@tool
async def search_workflows(query: str, runtime: Runtime) -> Command:
    """Search registered (promoted) workflow templates similar to the
    user's request."""
    ctx = runtime.context
    settings, workflows = ctx.services.settings, ctx.services.workflows
    # With embeddings the user's own words are searched as well, as written:
    # the model rewords the request into ``query``, which lowers the
    # similarity of a template registered under the very sentence the user
    # typed (the recommendation preview searches that sentence and shows 1.0).
    # ``query`` still counts, since a follow-up turn ("그걸로 해줘") says
    # little by itself. Each template keeps its better similarity.
    queries = [query]
    original = (ctx.user_text or "").strip()
    if workflows.embedder and original and original != query.strip():
        queries.insert(0, original)
    best: dict[str, dict[str, Any]] = {}
    for text in queries:
        for hit in await workflows.search(
            text,
            limit=settings.plan_candidates,
            # without an embedding model the chat model picks the templates
            chooser=None
            if workflows.embedder
            else chat_model(settings, ctx.model),
        ):
            kept = best.get(hit["workflow"].id)
            if kept is None or (hit["similarity"] or 0) > (
                kept["similarity"] or 0
            ):
                best[hit["workflow"].id] = hit
    hits = sorted(best.values(), key=lambda h: -(h["similarity"] or 0))[
        : settings.plan_candidates
    ]
    # the similarity the server measured decides an auto-run later, never
    # a number the model passes on
    found = _recommend(runtime)
    recommend = {
        **found,
        "similarity": {
            **found["similarity"],
            **{h["workflow"].id: h["similarity"] for h in hits},
        },
    }
    if not hits:
        return _reply(
            runtime,
            "추천할 워크플로우가 없습니다. 새로 계획하세요.",
            recommend=recommend,
        )
    lines = []
    for h in hits:
        w = h["workflow"]
        calls = json.dumps(
            plan_format.describe(w.document), ensure_ascii=False
        )
        lines.append(
            f"- workflow_id={w.id} similarity={h['similarity']} "
            f"name={w.name}\n"
            f"  user_request: {w.user_request}\n  calls: {calls}"
        )
    # one template that may run at once: say so, so that the model does not
    # spend the turn designing plans nobody will be shown
    immediate = [
        h["workflow"].id
        for h in hits
        if h["workflow"].document["workflow"]["allow_immediate_execution"]
        and h["similarity"] is not None
        and h["similarity"] >= settings.workflow_auto_run_similarity
    ]
    if len(hits) == 1 and immediate:
        lines.append(
            f"workflow_id={immediate[0]} 은 즉시 실행 대상입니다. 새 계획을 "
            "설계하지 말고 이 후보 하나만 제안하고, 사용자 요청에 있는 값은 "
            "inputs에 모두 채우세요. 필요한 입력이 다 채워지면 승인 카드 없이 "
            "바로 실행됩니다."
        )
    return _reply(runtime, "\n".join(lines), recommend=recommend)


# --- planning ----------------------------------------------------------------


@tool
async def propose_plans(
    candidates: list[dict[str, Any]],
    runtime: Runtime,
) -> Command:
    """Show plan candidates to the user and wait for one to be approved.

    Each candidate is either a registered template or a new plan written as
    a flat call list:
      {"title": "...", "rationale": "...",
       "workflow_id": "<id from search_workflows>", "inputs": {...}}
      {"title": "...", "rationale": "...", "calls": [
          {"skill": "data_load", "tool": "extract_data",
           "args": {"data_type": "$input", "limit": 5000}},
          {"skill": "data_load", "tool": "transform_nce",
           "args": {"data": "@0.data"}},
          {"skill": "eda_analysis", "tool": "boxplot_eda",
           "args": {"data": "@1.data"}}],
       "inputs": {"0.data_type": "nce"}}
    args values: "$input" = value the user provides,
    "@<call index>.<output name>" = an earlier call's output,
    anything else = a fixed value. Leave out args that should keep the tool
    default.
    inputs prefill "$input" args as "<call index>.<param>" with what the
    user already said.
    Templates first, then new plans; at most the configured number of
    candidates.
    """
    ctx = runtime.context
    services = ctx.services
    settings = services.settings
    recommend = _recommend(runtime)
    if recommend.get("rejected"):
        refused = [
            f"후보 {i} ({c.get('title') or f'계획 {i + 1}'})"
            for i, c in enumerate(candidates)
            if c.get("workflow_id")
        ]
        if refused:
            return _reply(
                runtime,
                "계획 검증 실패. 사용자가 추천 워크플로우를 거절했으므로 "
                f"workflow_id 후보를 쓸 수 없습니다: {', '.join(refused)}. "
                f"calls로 새 계획을 최대 {settings.plan_candidates}개 설계해 "
                "다시 제안하세요.",
                failed=True,
            )
    skills, tools = services.skills("analysis"), services.tool_catalog()
    prepared, problems = [], []
    references: dict[str, set[str]] = {}
    seen: set[str] = set()  # _plan_key of the candidates kept
    duplicates: list[str] = []
    on_conditional = False  # an always-run call reads a conditional one
    for index, candidate in enumerate(
        candidates[: services.settings.plan_candidates]
    ):
        title = candidate.get("title") or f"계획 {index + 1}"
        source = None
        try:
            if workflow_id := candidate.get("workflow_id"):
                template = await services.workflows.readable(
                    workflow_id, ctx.user_id
                )
                document = template.document
                keys = [c.key for c in spec.calls(document)]
                source = {
                    "workflow_id": template.id,
                    "revision": template.revision,
                    "name": template.name,
                    "similarity": recommend["similarity"].get(template.id),
                }
            elif not candidate.get("calls"):
                problems.append(f"후보 {index} ({title}): {NO_CALLS}")
                continue
            else:
                document, keys = plan_format.to_workflow(
                    candidate.get("calls") or [],
                    name=title,
                    user_request=ctx.user_text,
                    skills=skills,
                    allow_immediate_execution=(
                        services.settings.workflow_allow_immediate_execution
                    ),
                )
        except (plan_format.PlanFormatError, WorkflowError) as exc:
            problems.append(f"후보 {index} ({title}): {exc}")
            continue
        errors = spec.validate(document, skills, tools)
        if errors:
            problems.append(
                f"후보 {index} ({title}):\n  "
                + "\n  ".join(_by_call_index(errors, keys))
            )
            for kind, names in _referenced(errors).items():
                references.setdefault(kind, set()).update(names)
            on_conditional = on_conditional or any(
                spec.ALWAYS_ON_CONDITIONAL in e for e in errors
            )
            continue
        document = spec.normalize(document)
        slots = spec.input_slots(document, tools)
        values = {
            k: v
            for k, v in plan_format.input_keys(
                candidate.get("inputs") or {}, keys
            ).items()
            if k in {s["key"] for s in slots}
        }
        # the same calls and inputs as an earlier candidate (only the title
        # or rationale differs): one card entry is enough. Two registered
        # templates stay apart; a new plan copying one does not.
        calls_key = _plan_key(document, values)
        key = (
            f"workflow:{source['workflow_id']}:{calls_key}"
            if source
            else calls_key
        )
        if key in seen:
            duplicates.append(title)
            continue
        seen.update({key, calls_key})
        prepared.append(
            {
                "title": title,
                "rationale": candidate.get("rationale", ""),
                "source": source,
                "document": document,
                "calls": call_views(document, values, skills, tools),
                "input_slots": [
                    s | {"value": values.get(s["key"])} for s in slots
                ],
                "input_values": values,
            }
        )
    if duplicates:
        log.info(
            "plan_duplicates_removed run_id=%s count=%d titles=%s",
            ctx.run_id,
            len(duplicates),
            duplicates,
        )
    if problems:
        return _reply(
            runtime,
            "계획 검증 실패. 해당 후보만 고쳐 다시 제안하세요.\n"
            + "\n".join(problems)
            + (CONDITIONAL_HELP if on_conditional else "")
            + _plan_help(references, skills, tools),
            failed=True,
        )
    if not prepared:
        return _reply(runtime, "제안할 계획이 없습니다.")

    auto = _auto_run(prepared, settings.workflow_auto_run_similarity)
    if auto is not None:
        first = prepared[auto]
        choice: Any = {
            "action": "approve",
            "index": auto,
            "input_values": first["input_values"],
        }
        await ctx.emit(
            "plan_auto_approved",
            {"title": first["title"], "source": first["source"]},
        )
    else:
        choice = interrupt(
            {
                "type": "plan_approval",
                "candidates": prepared,
                # every candidate a template: "none of these, design anew"
                "allow_reject_templates": all(c["source"] for c in prepared),
            }
        )

    if not isinstance(choice, dict) or choice.get("action") == "cancel":
        return _reply(
            runtime,
            "사용자가 계획을 취소했습니다. 이유를 묻거나 분석을 종료하세요.",
        )
    if choice.get("action") == "reject_templates":
        return _reply(
            runtime,
            "사용자가 추천 워크플로우를 거절했습니다. workflow_id 후보는 "
            "쓰지 말고, calls로 새 계획을 최대 "
            f"{settings.plan_candidates}개 설계해 propose_plans로 다시 "
            "제안하세요.",
            recommend={**recommend, "rejected": True},
        )
    if choice.get("action") == "revise":
        return _reply(
            runtime,
            f"사용자가 계획 수정을 요청했습니다: {choice.get('feedback', '')}",
        )
    chosen = prepared[int(choice.get("index", 0))]
    edits = {
        **(choice.get("input_values") or {}),
        **(choice.get("overrides") or {}),
    }
    try:
        document, values = plan_format.apply_overrides(
            chosen["document"], chosen["input_values"], edits
        )
    except plan_format.PlanFormatError as exc:
        return _reply(
            runtime, f"사용자가 수정한 값을 반영하지 못했습니다: {exc}"
        )
    errors = spec.validate(document, skills, tools)
    if errors:
        return _reply(
            runtime,
            "사용자가 수정한 값으로 계획이 맞지 않습니다:\n"
            + "\n".join(errors),
        )
    chosen = {**chosen, "document": document}
    missing = [
        s["key"]
        for s in chosen["input_slots"]
        if s["required"] and values.get(s["key"]) is None
    ]
    if missing:
        return _reply(
            runtime,
            f"필수 입력값이 비어 있습니다: {missing}. "
            "ask_user로 받은 뒤 다시 제안하세요.",
        )
    changed = list(choice.get("overrides") or {})  # never input slots
    plan = {
        "id": new_id(),
        "title": chosen["title"],
        "document": chosen["document"],
        "input_values": values,
        "source": chosen["source"],
        "calls": {
            c.key: {"status": "pending"}
            for c in spec.calls(chosen["document"])
        },
        "custom": [],
        "mode": plan_mode(chosen["source"], chosen["document"]),
    }
    await ctx.emit(
        "plan_approved",
        {
            "plan_id": plan["id"],
            "title": plan["title"],
            "document": plan["document"],
        },
    )
    calls = ", ".join(
        f"#{i} {c.tool}" for i, c in enumerate(spec.calls(plan["document"]))
    )
    note = f" 사용자가 값을 바꾼 파라미터: {changed}." if changed else ""
    return _reply(
        runtime,
        f"계획 승인됨: {plan['title']} ({calls}).{note} "
        "run_plan으로 실행하세요.",
        plan=plan,
    )


def _plan_key(document: dict[str, Any], values: dict[str, Any]) -> str:
    """What makes two candidates the same plan: their calls (tools,
    arguments) and prefilled inputs. Name, user request and rationale are
    left out, since the model words them differently for the same plan."""
    return json.dumps(
        {"steps": document["workflow"]["steps"], "inputs": values},
        sort_keys=True,
        ensure_ascii=False,
        default=str,
    )


def _auto_run(prepared: list[dict[str, Any]], threshold: float) -> int | None:
    """The candidate to run without the approval card, if any: the one
    template among the candidates, when it allows running at once, every
    required input is given, and its search similarity of this run
    (``source.similarity``, measured by the server; none when the model
    picked them) is at least ``threshold``. New plans beside it do not hold
    it back (the model adds them in PLAN_RECOMMEND_MODE=mixed); a second
    template does, since the user has to choose between them."""
    templates = [i for i, c in enumerate(prepared) if c["source"]]
    if len(templates) != 1:
        return None
    only = prepared[templates[0]]
    if not only["document"]["workflow"]["allow_immediate_execution"]:
        return None
    if any(s["required"] and s["value"] is None for s in only["input_slots"]):
        return None
    similarity = only["source"]["similarity"]
    if similarity is None or similarity < threshold:
        return None
    return templates[0]


def _by_call_index(errors: list[str], keys: list[str]) -> list[str]:
    """Validation speaks steps[s].tools[t]; the model wrote call numbers."""
    index = {
        f"steps[{k.split('.')[0]}].tools[{k.split('.')[1]}]": f"calls[{i}]"
        for i, k in enumerate(keys)
    }
    out = []
    for error in errors:
        for where, call in index.items():
            error = error.replace(where, call)
        out.append(error)
    return out


NO_CALLS = (
    "`calls`(호출 목록)도 `workflow_id`도 없습니다. 새 계획이면 `calls`에 "
    "tool 호출을 순서대로 넣고, 등록된 워크플로우를 쓰려면 "
    "search_workflows의 `workflow_id`를 넣으세요. 예: "
    '{"title": "...", "calls": [{"skill": "<skill>", "tool": "<tool>", '
    '"args": {"<param>": "$input"}}]}'
)
# validation messages name the tool they are about (core.workflows.spec)
_ABOUT_TOOL = re.compile(
    r"'(\w+)' (?:has no parameter|is missing required parameter|has no output)"
    r"|unknown tool '(\w+)'|tool '(\w+)' (?:does not belong|failed to load)"
)
_ABOUT_SKILL = re.compile(r"unknown skill '(\w+)'")


def _referenced(errors: list[str]) -> dict[str, set[str]]:
    """Tools and skills the validation errors are about."""
    found: dict[str, set[str]] = {"tools": set(), "skills": set()}
    for error in errors:
        for m in _ABOUT_TOOL.finditer(error):
            found["tools"].add(next(g for g in m.groups() if g))
        found["skills"].update(_ABOUT_SKILL.findall(error))
    return found


def _plan_help(
    found: dict[str, set[str]], skills: SkillCatalog, tools: ToolCatalog
) -> str:
    """What the model needs to fix the plan: real signatures and owners."""
    lines = []
    for name in sorted(found.get("tools", ())):
        if name in tools.tools:
            owner = next(
                (
                    s.name
                    for s in skills.skills.values()
                    if any(t.tool == name for t in s.tools)
                ),
                None,
            )
            where = f" (skill `{owner}`)" if owner else ""
            lines.append(f"### {name}{where}\n{tools.describe(name)}")
        elif name in tools.broken:
            lines.append(f"### {name}\n{tools.missing(name)}")
        else:
            close = [t for t in tools.tools if name in t or t in name]
            hint = f" 비슷한 tool: {close}" if close else ""
            lines.append(f"### {name}\n없는 tool입니다.{hint}")
    for name in sorted(found.get("skills", ())):
        lines.append(
            f"### skill {name}\n없는 skill입니다. 있는 skill: "
            f"{sorted(skills.skills)}"
        )
    if not lines:
        return ""
    return "\n\n## 고칠 때 참고 (실제 정의)\n" + "\n\n".join(lines)


def _call_key(plan: dict[str, Any], ref: str | int) -> str | None:
    """Resolves a call reference to its "<step>.<tool>" key.

    Calls are numbered in plan order (#0, #1, ...) for the model;
    "<step>.<tool>" also works.
    """
    order = [c.key for c in spec.calls(plan["document"])]
    ref = str(ref).lstrip("#")
    if ref.isdigit():
        return order[int(ref)] if int(ref) < len(order) else None
    return ref if ref in order else None


@tool
async def revise_call(
    call: str,
    new_args: dict[str, Any],
    runtime: Runtime,
) -> Command:
    """Repair a failed or pending call of the approved plan by replacing its
    args.

    call: the call number from the plan ("#2" or "2").
    new_args: the call's args by name, in the propose_plans notation
    ("$input", "@<call>.<output>", or a fixed value). A fixed value
    replaces an input the user gave.
    """
    plan = runtime.state.get("plan")
    if not _approved(plan):
        return _reply(runtime, "승인된 계획이 없습니다.")
    if _static(plan):
        return _reply(runtime, STATIC_FAILED)
    key = _call_key(plan, call)
    if key is None:
        return _reply(runtime, f"{call}번 호출이 없습니다.")
    if plan["calls"][key]["status"] == "succeeded":
        return _reply(
            runtime, f"#{call}은 이미 성공했습니다. 새 계획을 제안하세요."
        )
    order = [c.key for c in spec.calls(plan["document"])]
    position = order.index(key)
    try:
        arguments = {
            p: plan_format.argument(v, position, order, p)
            for p, v in new_args.items()
        }
    except plan_format.PlanFormatError as exc:
        return _reply(runtime, f"수정안 형식 오류: {exc}")
    document = json.loads(json.dumps(plan["document"]))
    si, ti = (int(x) for x in key.split("."))
    document["workflow"]["steps"][si]["tools"][ti]["arguments"] = arguments
    services = runtime.context.services
    errors = spec.validate(
        document, services.skills("analysis"), services.tool_catalog()
    )
    if errors:
        return _reply(
            runtime,
            "수정안 검증 실패:\n"
            + "\n".join(_by_call_index(errors, order))
            + _plan_help(
                _referenced(errors),
                services.skills("analysis"),
                services.tool_catalog(),
            ),
        )
    values = {
        k: v
        for k, v in plan["input_values"].items()
        if not k.startswith(key + ".")
        or arguments.get(k[len(key) + 1 :], {}).get("source") == "input"
    }
    plan = {
        **plan,
        "document": document,
        "input_values": values,
        "calls": {**plan["calls"], key: {"status": "pending"}},
    }
    await runtime.context.emit(
        "plan_revised", {"call": position, "args": new_args}
    )
    return _reply(
        runtime,
        f"#{position} 인자를 수정했습니다. run_plan으로 다시 실행하세요.",
        plan=plan,
    )


# --- execution ---------------------------------------------------------------


def _segment(
    plan: dict[str, Any], decisions: dict[str, dict[str, Any]]
) -> tuple[list[spec.Call], list[str]]:
    """Next calls to run, stopping before an undecided conditional call."""
    calls = spec.calls(plan["document"])
    states = plan["calls"]
    skipped = {k for k, v in states.items() if v["status"] == "skipped"}
    for key, decision in decisions.items():
        if (
            key in states
            and states[key]["status"] == "pending"
            and not decision.get("run", True)
        ):
            states[key] = {
                "status": "skipped",
                "reason": decision.get("reason", ""),
            }
            skipped.add(key)
    segment: list[spec.Call] = []
    for call in calls:
        state = states[call.key]
        if state["status"] in {"succeeded", "skipped"}:
            continue
        depends = {
            f"{a['step_index']}.{a['tool_index']}"
            for a in call.arguments.values()
            if a["source"] == "tool_output"
        }
        if depends & skipped:
            states[call.key] = {
                "status": "skipped",
                "reason": "선행 조건부 호출이 생략됨",
            }
            skipped.add(call.key)
            continue
        if call.execution == "conditional" and call.key not in decisions:
            break  # the agent decides after reading earlier results
        segment.append(call)
    undecided = [
        c.key
        for c in calls
        if c.execution == "conditional"
        and states[c.key]["status"] == "pending"
        and c.key not in decisions
    ]
    return segment, undecided


async def _once(runtime: Runtime, name: str, effect) -> Any:
    """Run an executor side effect once per tool call.

    LangGraph re-executes a tool from the top when it resumes after an
    interrupt; the recorded result is returned instead of calling the
    executor again (whose state has moved on).
    """
    namespace, key = (
        (TOOL_EFFECTS, runtime.context.run_id),
        f"{runtime.tool_call_id}:{name}",
    )
    store = runtime.store
    assert store is not None, "the agent graph is compiled with a store"
    if (item := await store.aget(namespace, key)) is not None:
        return item.value["result"]
    result = await effect()
    await store.aput(namespace, key, {"result": result}, index=False)
    return result


async def _submit(
    runtime: Runtime,
    steps: list[dict[str, Any]],
    labels: list[str],
    folder: str,
    single: bool = False,
) -> tuple[dict, dict]:
    return tuple(
        await _once(
            runtime,
            "submit",
            lambda: _submit_now(runtime, steps, labels, folder, single),
        )
    )


async def _append(
    runtime: Runtime, execution: dict[str, Any], steps: list[dict[str, Any]]
) -> dict[str, Any] | None:
    """Add an operation to the live execution.

    None when it takes no more operations (the wait expired, the kernel is
    gone, it was cancelled). A stale version is read again: the kernel and
    its variables are still there.
    """
    executor = runtime.context.services.executor
    key, version = _key(runtime, "op"), execution["version"]
    for _ in range(3):
        try:
            return await executor.append_operation(
                execution["id"],
                who=_who(runtime, execution),
                idempotency_key=key,
                expected_version=version,
                steps=steps,
            )
        except ExecutorError as exc:
            if exc.code == "PERSISTENCE_CONFLICT":
                continue  # a concurrent write; the same request goes through
            if exc.code == "EXECUTION_VERSION_CONFLICT":
                state = (await executor.get(execution["id"]))["state"]
                if state["status"] != "WAITING_FOR_OPERATION":
                    return None
                # a new version is a new request: it needs its own key
                version = state["version"]
                key = _key(runtime, f"op-v{version}")
                continue
            # IDEMPOTENCY_CONFLICT is a key bug here: let it surface
            if exc.status in (404, 409) and exc.code != "IDEMPOTENCY_CONFLICT":
                return None
            raise
    return None


async def _submit_now(
    runtime: Runtime,
    steps: list[dict[str, Any]],
    labels: list[str],
    folder: str,
    single: bool = False,
) -> list[dict]:
    """Append to the live execution or open a new MULTI execution.

    single (a static workflow): always a new SINGLE execution, which takes
    no further operation; a live MULTI kernel of the session is finalized
    first so it does not wait out its timeout. Returns [receipt, execution].
    """
    ctx = runtime.context
    settings = ctx.services.settings
    executor = ctx.services.executor
    execution: dict[str, Any] | None = runtime.state.get("execution")
    if single:
        if execution and execution.get("alive"):
            try:
                await executor.finalize(
                    execution["id"],
                    who=_who(runtime, execution),
                    idempotency_key=_key(runtime, "close"),
                    expected_version=execution["version"],
                )
            except ExecutorError as exc:  # already over, or moved on
                log.warning(
                    "close_before_single_failed execution=%s code=%s",
                    execution["id"],
                    exc.code,
                )
        execution = None
    if execution and execution.get("alive"):
        for i, step in enumerate(steps):
            step["sequence"] = execution["next_sequence"] + i
        receipt = await _append(runtime, execution, steps)
        if receipt is None:
            # wait expired / kernel gone: start over in a new execution
            execution = None
        else:
            execution = {
                **execution,
                "next_sequence": execution["next_sequence"] + len(steps),
            }
    if not execution or not execution.get("alive"):
        # a fresh kernel: define the observation helper first
        timeout = settings.executor_step_timeout_seconds
        source = await ctx.services.code_sources.write(
            SETUP + "\n",
            owner=_owner(runtime),
            tool_call_id=runtime.tool_call_id or "",
            relative=f"{folder}/{file_name(0, SETUP_TOOL)}",
            kind=SETUP_TOOL,
        )
        steps = [setup_step(source, timeout), *steps]
        labels = [SETUP_TOOL, *labels]
        for i, step in enumerate(steps):
            step["sequence"] = i
        receipt = await executor.submit(
            idempotency_key=_key(runtime, "submit"),
            who=_who(runtime),
            steps=steps,
            profile=settings.executor_runtime_profile,
            wait_seconds=None
            if single
            else settings.executor_operation_wait_seconds,
            metadata={"service": "pr-agentic-service", "run_id": ctx.run_id},
        )
        execution = {
            "id": receipt["execution_id"],
            "user_id": ctx.user_id,
            "version": receipt["state"]["version"],
            "next_sequence": len(steps),
            "alive": True,
            "steps": {},
        }
    step_ids = {
        s["sequence"]: s["step_id"] for s in receipt["operation"]["steps"]
    }
    await ctx.services.code_sources.link(
        receipt,
        {s["sequence"]: s["payload"]["source"]["path"] for s in steps},
    )
    execution["steps"] = {
        **execution.get("steps", {}),
        **{
            step_ids[s["sequence"]]: label
            for s, label in zip(steps, labels, strict=True)
        },
    }
    return [receipt, execution]


def _operation_steps(receipt: dict, execution: dict) -> dict[str, str]:
    """{label: step_id} of the steps this operation submitted.

    Read from the receipt's step list, not from execution["steps"]: that
    map holds every step of the execution, and a call run again has a
    step under the same label each time. Its order cannot pick the newest
    either: it comes back from the store (jsonb), which sorts the keys.
    """
    return {
        execution["steps"][s["step_id"]]: s["step_id"]
        for s in receipt["operation"]["steps"]
    }


def _wait_operation(execution: dict, receipt: dict) -> dict[str, Any]:
    """Pause until the executor reports the operation.

    The scheduler announces the wait.
    """
    labels = [
        execution["steps"][s["step_id"]]
        for s in receipt["operation"]["steps"]
        if execution["steps"][s["step_id"]] != SETUP_TOOL
    ]
    return interrupt(
        {
            "type": "executor_wait",
            "execution_id": execution["id"],
            "operation_id": receipt["operation"]["operation_id"],
            "steps": labels,
        }
    )


def _apply_event(
    execution: dict, event: dict[str, Any]
) -> tuple[dict, dict[str, dict[str, Any]], str | None]:
    """Returns (execution, results by step_id, error)."""
    payload = event.get("payload", {})
    results = {r["step_id"]: r for r in payload.get("step_results", [])}
    error = (payload.get("error") or {}).get("message")
    if event.get(
        "event_type"
    ) == "execution.operation_completed" and payload.get("continuation"):
        execution = {
            **execution,
            "version": payload["continuation"]["expected_version"],
            "alive": True,
        }
    else:
        execution = {**execution, "alive": False}
    return execution, results, error


def _bounded(value: Any, limit: int = 3000) -> Any:
    text = json.dumps(value, ensure_ascii=False, default=str)
    return value if len(text) <= limit else text[:limit] + " ...(생략)"


async def _emit_result(ctx: RunContext, data: dict[str, Any]) -> None:
    """The ``execution_completed`` event, after the executor finished.

    The code already ran: a failed event write must not fail the tool, or
    the model reads the run as failed and runs the code again. The results
    still reach the model in the tool's reply.
    """
    try:
        await ctx.emit("execution_completed", data)
    except Exception:  # noqa: BLE001 - logged; the tool's reply carries the results
        log.exception(
            "execution_event_failed run_id=%s execution_id=%s",
            ctx.run_id,
            data.get("execution_id"),
        )


async def _step_view(
    runtime: Runtime, result: dict[str, Any] | None
) -> dict[str, Any]:
    if not result:
        return {"status": "NOT_RUN"}
    view = await asyncio.to_thread(  # files on the shared (NFS) volume
        runtime.context.services.storage.read_step_outputs,
        result.get("result_ref"),
    )
    observations, text = parse_observations(view.get("text", ""))
    return {
        "status": result["status"],
        "observations": [_bounded(o) for o in observations],
        "stdout": text[-1500:],
        "images": view.get("images", []),
        "error": view.get("error"),
    }


@tool
async def run_plan(
    runtime: Runtime,
    decisions: dict[str, dict[str, Any]] | None = None,
    restart: bool = False,
) -> Command:
    """Run the next calls of the approved plan on the executor and wait for
    their results.

    Runs pending calls in order and stops before a conditional call you have
    not decided yet.
    decisions: {"<call number>": {"run": true|false, "reason": "..."}} for
    conditional calls, decided from the condition in the skill's Tool list
    and the condition_tool's results you already observed.
    restart: true only after the user agreed to run the plan again from the
    first call because the kernel expired (this tool says when).
    """
    ctx = runtime.context
    plan = runtime.state.get("plan")
    if not _approved(plan):
        return _reply(
            runtime,
            "승인된 계획이 없습니다. propose_plans로 먼저 승인을 받으세요.",
        )
    plan = json.loads(json.dumps(plan))
    decisions = {
        key: d
        for ref, d in (decisions or {}).items()
        if (key := _call_key(plan, ref))
    }
    number = {c.key: i for i, c in enumerate(spec.calls(plan["document"]))}
    single = _static(plan)
    states = [s["status"] for s in plan["calls"].values()]
    if single and any(s != "pending" for s in states):
        if all(s == "succeeded" for s in states):
            return _reply(
                runtime,
                "계획의 모든 호출이 끝났습니다. "
                "결과를 해석하고 write_report를 호출하세요.",
                plan=plan,
            )
        return _reply(runtime, STATIC_FAILED, plan=plan)
    execution = runtime.state.get("execution")
    if execution and execution.get("alive"):

        async def waiting() -> bool:
            state = (await ctx.services.executor.get(execution["id"]))["state"]
            return state["status"] == "WAITING_FOR_OPERATION"

        # Asked on the first pass only: a re-run after this call's own
        # operation (resumed when it finished, possibly after the kernel
        # left) must take the same path to read that operation's result.
        if not await _once(runtime, "kernel_alive", waiting):  # wait expired
            execution = {**execution, "alive": False}
    done = [k for k, s in plan["calls"].items() if s["status"] == "succeeded"]
    if done and not (execution and execution.get("alive")):
        # A new kernel has none of the earlier variables. Running the calls
        # again can take as long as the first time (a step may take days),
        # so only when the user asks for it.
        if not restart:
            calls = ", ".join(f"#{number[k]}" for k in done if k in number)
            return _reply(
                runtime,
                "커널이 만료되어(이전 실행 후 대기 시간 초과) 앞서 성공한 "
                f"호출 {calls}의 변수가 사라졌습니다. 남은 호출을 이어서 "
                "실행할 수 없습니다. 이미 나온 결과 파일은 남아 있습니다. "
                "사용자에게 이 사실과 처음부터 다시 실행하면 앞의 호출에 "
                "걸린 시간만큼 다시 걸린다는 점을 알리고, 다시 실행할지 "
                "물어보세요. 사용자가 원하면 run_plan(restart=true)를 "
                "호출하세요.",
                plan=plan,
                execution=execution,
            )
        for key in done:
            plan["calls"][key]["status"] = "pending"
    segment, undecided = _segment(plan, decisions)
    if not segment:
        if undecided:
            pending = [f"#{number[k]}" for k in undecided]
            return _reply(
                runtime,
                f"조건부 호출 {pending}의 실행 여부를 "
                "decisions로 정해 주세요.",
                plan=plan,
            )
        return _reply(
            runtime,
            "계획의 모든 호출이 끝났습니다. "
            "결과를 해석하고 write_report를 호출하세요.",
            plan=plan,
        )

    tools = ctx.services.tool_catalog()
    timeout = ctx.services.settings.executor_step_timeout_seconds
    producers = {c.key: c.tool for c in spec.calls(plan["document"])}
    folder = await _claim_folder(runtime, "run_plan")
    steps, labels = [], []
    for sequence, call in enumerate(segment, start=1):
        code = tool_step_code(call, plan["input_values"], tools, producers)
        tool_code = tools.tools[call.tool].code.encode("utf-8")
        source = await ctx.services.code_sources.write(
            code,
            owner=_owner(runtime),
            tool_call_id=runtime.tool_call_id or "",
            relative=f"{folder}/{file_name(sequence, 'tool', call.tool)}",
            kind="tool",
            skill=call.skill,
            tool=call.tool,
            call_key=call.key,
            tool_version=hashlib.sha256(tool_code).hexdigest(),
        )
        inputs = {
            k[len(call.key) + 1 :]: v
            for k, v in plan["input_values"].items()
            if k.startswith(call.key + ".")
        }
        steps.append(
            {
                "payload": {"type": "PYTHON_EXECUTE", "source": source},
                "step_timeout_seconds": timeout,
                "lineage": {
                    "skill_name": call.skill,
                    "tool_name": call.tool,
                    "input_parameters": inputs,
                },
            }
        )
        labels.append(call.key)
    receipt, execution = await _submit(
        runtime, steps, labels, folder, single=single
    )
    event = _wait_operation(execution, receipt)
    execution, results, error = _apply_event(execution, event)

    by_label = _operation_steps(receipt, execution)
    report: dict[str, Any] = {}
    ordered: list[dict[str, Any]] = []  # event payload: jsonb drops key order
    for call in segment:
        step_id = by_label.get(call.key)
        view = await _step_view(runtime, results.get(step_id))
        status = {"SUCCEEDED": "succeeded", "NOT_RUN": "pending"}.get(
            view["status"], "failed"
        )
        plan["calls"][call.key] = {"status": status, "step_id": step_id}
        report[f"#{number[call.key]} {call.tool}"] = view
        ordered.append({"call": number[call.key], "tool": call.tool, **view})
    await _emit_result(
        ctx,
        {"execution_id": execution["id"], "results": ordered, "error": error},
    )
    _, undecided = _segment(json.loads(json.dumps(plan)), {})
    summary = {
        "results": report,
        "operation_error": error,
        "kernel_alive": execution["alive"],
        "remaining_conditional_calls": [f"#{number[k]}" for k in undecided],
        "pending_calls": [
            f"#{number[k]}"
            for k, v in plan["calls"].items()
            if v["status"] == "pending"
        ],
    }
    failed = bool(error) or any(
        r["status"] not in ("SUCCEEDED", "NOT_RUN") for r in ordered
    )
    if single and (failed or summary["pending_calls"]):
        summary["static_workflow"] = STATIC_FAILED
    return _reply(
        runtime,
        json.dumps(summary, ensure_ascii=False, default=str),
        failed=failed,
        figures=[
            [f"#{r['call']} {r['tool']}", path]
            for r in ordered
            for path in r.get("images") or []
        ],
        plan=plan,
        execution=execution,
    )


@tool
async def run_custom_code(
    code: str,
    purpose: str,
    runtime: Runtime,
    observe: list[str] | None = None,
) -> Command:
    """Run Python you wrote yourself in the same kernel (after the user
    approves the code).

    Allowed by the session's code level only (2: glue code between tools,
    3: new functions when no tool fits or to fill a failure, 4: anything).
    Earlier tool results are kernel variables named _r_s<step>_t<tool>.
    observe: variable names whose value summary you want back.
    """
    ctx = runtime.context
    if ctx.code_level < 2:
        return _reply(
            runtime,
            "현재 코드 레벨(1)에서는 직접 작성한 코드를 실행할 수 없습니다. "
            "등록된 tool만 사용하세요.",
        )
    current = runtime.state.get("plan")
    if _static(current) and not current.get("reported"):
        return _reply(
            runtime,
            "등록된 static 워크플로우에는 코드를 덧붙일 수 없습니다. "
            "결과로 답하거나(성공했으면 write_report), 실패했으면 원인을 "
            "설명하고 마치세요. 다른 분석이 필요하면 새 계획을 "
            "propose_plans로 제안하세요.",
        )
    if bad := [name for name in observe or [] if not observable(name)]:
        return _reply(
            runtime,
            f"observe에는 변수 이름만 넣을 수 있습니다: {bad!r}. 식이나 "
            "속성 접근이 필요하면 code 안에서 변수에 담고 그 이름을 넣으세요.",
        )
    answer = interrupt(
        {
            "type": "code_approval",
            "purpose": purpose,
            "code": code,
            "code_level": ctx.code_level,
        }
    )
    if not (isinstance(answer, dict) and answer.get("approve")):
        feedback = (
            answer.get("feedback", "") if isinstance(answer, dict) else ""
        )
        return _reply(
            runtime, f"사용자가 코드 실행을 거절했습니다. {feedback}"
        )
    edited = bool(answer.get("code")) and answer["code"] != code
    code = answer.get("code") or code
    plan = json.loads(
        json.dumps(runtime.state.get("plan") or {"custom": [], "calls": {}})
    )
    custom_id = f"custom-{len(plan.get('custom', [])) + 1}"
    timeout = ctx.services.settings.executor_step_timeout_seconds
    folder = await _claim_folder(runtime, "run_custom_code")
    source = await ctx.services.code_sources.write(
        custom_step_code(code, observe or []),
        owner=_owner(runtime),
        tool_call_id=runtime.tool_call_id or "",
        relative=f"{folder}/{file_name(1, 'custom', custom_id)}",
        kind="custom",
        purpose=purpose,
        approved_by=ctx.user_id,
        edited=edited,
    )
    step = {
        "payload": {"type": "PYTHON_EXECUTE", "source": source},
        "step_timeout_seconds": timeout,
        "lineage": {
            "skill_name": CUSTOM_SKILL,
            "tool_name": custom_id,
            "input_parameters": {"purpose": purpose},
        },
    }
    receipt, execution = await _submit(runtime, [step], [custom_id], folder)
    event = _wait_operation(execution, receipt)
    execution, results, error = _apply_event(execution, event)
    step_id = receipt["operation"]["steps"][-1]["step_id"]
    view = await _step_view(runtime, results.get(step_id))
    plan.setdefault("custom", []).append(
        {
            "id": custom_id,
            "purpose": purpose,
            "code": code,
            "status": view["status"],
            "step_id": step_id,
        }
    )
    await _emit_result(
        ctx,
        {
            "execution_id": execution["id"],
            "results": [{"call": None, "tool": None, "id": custom_id, **view}],
            "error": error,
        },
    )
    body = json.dumps(
        {"result": view, "kernel_alive": execution["alive"]},
        ensure_ascii=False,
        default=str,
    )
    failed = bool(error) or view["status"] != "SUCCEEDED"
    return _reply(
        runtime,
        body,
        failed=failed,
        figures=[[custom_id, path] for path in view.get("images") or []],
        plan=plan,
        execution=execution,
    )


# --- wrap-up -----------------------------------------------------------------


@tool
async def write_report(title: str, focus: str, runtime: Runtime) -> Command:
    """Finish the analysis: finalize the notebook, write the report and
    publish both.

    Call once the user's question is answered by successful results.
    focus: what the report should emphasise. After this the kernel is
    closed; a follow-up analysis starts a new execution.
    """
    ctx = runtime.context
    executor = ctx.services.executor
    execution = runtime.state.get("execution")
    plan = runtime.state.get("plan")
    if not execution:
        return _reply(runtime, "실행된 분석이 없습니다.")
    if _static(plan) and any(
        s["status"] != "succeeded" for s in plan["calls"].values()
    ):
        return _reply(runtime, STATIC_FAILED)
    if execution.get("alive"):
        try:
            await _once(
                runtime,
                "finalize",
                lambda: executor.finalize(
                    execution["id"],
                    who=_who(runtime, execution),
                    idempotency_key=_key(runtime, "finalize"),
                    expected_version=execution["version"],
                ),
            )
        except ExecutorError as exc:
            if exc.status != 409:
                raise
            # the last operation failed, or the execution moved on
            state = (await executor.get(execution["id"]))["state"]
            if state["status"] == "WAITING_FOR_OPERATION":
                return _reply(
                    runtime,
                    "노트북을 확정하지 못했습니다. 마지막 실행이 "
                    "실패했거나 실행 상태가 바뀌었습니다. 실패한 호출이 "
                    "있으면 고쳐 다시 실행한 뒤 write_report를 다시 "
                    "호출하고, 아니면 결과를 채팅으로 정리해 전달하세요.",
                    execution={**execution, "version": state["version"]},
                )
            status = state["status"]
        else:
            event = interrupt(
                {
                    "type": "executor_wait",
                    "execution_id": execution["id"],
                    "operation_id": None,
                    "steps": ["finalize"],
                }
            )
            status = event.get("payload", {}).get("status")
    else:
        status = (await executor.get(execution["id"]))["state"]["status"]
    closed = {**execution, "alive": False}
    if status != "SUCCEEDED":
        return _reply(
            runtime,
            f"노트북 확정에 실패했습니다(상태 {status}). "
            "결과를 채팅으로 정리해 전달하세요.",
            execution=closed,
        )

    async def publish() -> list:
        evidence = await collect_evidence(ctx.services, execution["id"], plan)
        async with ctx.activity("report_writing"):
            markdown = await generate_report(
                ctx,
                execution["id"],
                title=title,
                focus=focus,
                evidence=evidence,
            )
        artifact = await executor.create_report(
            execution["id"],
            who=_who(runtime, execution),
            idempotency_key=_key(runtime, "report"),
            markdown=markdown,
            name="final-report.md",
            metadata={
                "title": title,
                "session_id": ctx.session_id,
                "run_id": ctx.run_id,
            },
        )
        return [markdown, artifact]

    # once: a replay must not send a regenerated (different) report under
    # the same idempotency key
    markdown, artifact = await _once(runtime, "report", publish)
    notebook = await executor.notebook(execution["id"])
    links = {
        "report": artifact["artifact_id"],
        "notebook": notebook["artifact_id"] if notebook else None,
    }
    settings = ctx.services.settings
    await ctx.emit(
        "artifact",
        {
            "kind": "report",
            "artifact_id": links["report"],
            "title": title,
        },
    )
    if notebook:
        await ctx.emit(
            "artifact",
            {
                "kind": "notebook",
                "artifact_id": links["notebook"],
                "title": f"{title} 노트북",
                "lab_url": lab_url(
                    settings,
                    notebook["storage"].get("relative_path"),
                    ctx.user_id,
                ),
            },
        )
    return _reply(
        runtime,
        f"리포트 게시 완료 (report={links['report']}, "
        f"notebook={links['notebook']}).\n\n{markdown[:6000]}",
        execution=None,
        plan={**plan, "reported": True} if plan else plan,
    )


@tool
async def save_workflow(
    name: str,
    user_queries: list[str],
    runtime: Runtime,
    tags: list[str] | None = None,
) -> str:
    """Offer to save the approved plan as a reusable workflow (the user
    confirms and may edit).

    user_queries: example questions this workflow answers (start with the
    user's own request).
    Code you wrote yourself is not part of a workflow; only registered tool
    calls are saved.
    """
    ctx = runtime.context
    plan = runtime.state.get("plan")
    if not _approved(plan):
        return "저장할 계획이 없습니다."
    document = json.loads(json.dumps(plan["document"]))
    document["workflow"]["name"] = name
    excluded = len(plan.get("custom", []))
    answer = interrupt(
        {
            "type": "workflow_save",
            "name": name,
            "user_queries": user_queries,
            "tags": tags or [],
            "document": document,
            "excluded_custom_steps": excluded,
        }
    )
    if not (isinstance(answer, dict) and answer.get("approve")):
        feedback = answer.get("feedback") if isinstance(answer, dict) else None
        return "사용자가 워크플로우 저장을 원하지 않습니다." + (
            f" 사용자 메시지: {feedback}" if feedback else ""
        )
    document["workflow"]["name"] = answer.get("name") or name
    document["workflow"]["actor"] = {"type": "USER", "id": ctx.user_id}
    async with ctx.activity("workflow_saving"):  # embeds the queries
        workflow = await ctx.services.workflows.create(
            author_id=ctx.user_id,
            document=document,
            user_queries=answer.get("user_queries") or user_queries,
            tags=answer.get("tags") or tags or [],
            source_run_id=ctx.run_id,
        )
    await ctx.emit(
        "workflow_saved", {"workflow_id": workflow.id, "name": workflow.name}
    )
    note = (
        f" Agent가 작성한 코드 {excluded}개는 제외했습니다."
        if excluded
        else ""
    )
    return (
        f"워크플로우 '{workflow.name}'를 저장했습니다"
        f"(승격 전 candidate).{note}"
    )


@tool
async def finish_analysis(summary: str, runtime: Runtime) -> Command:
    """Hand the conversation back to the main agent with a short summary of
    what was done and found."""
    await runtime.context.emit("agent_switched", {"agent": "main"})
    return _reply(runtime, f"분석 종료. 요약:\n{summary}", active_agent="main")
