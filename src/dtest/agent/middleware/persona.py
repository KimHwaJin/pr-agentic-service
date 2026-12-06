"""One agent graph, two personas (main / analyst) switched by tool hand-offs.

Per model call this middleware picks the active persona's Markdown prompt,
exposes only that persona's tools, injects project instructions + project
memory (never stored in the message history) and hides the other persona's
catalog reads so neither carries skills it does not need.

A turn ends when a model reply has no tool calls. That is the main agent's
answer; the analyst must hand back with finish_analysis. A text-only analyst
reply is dropped and the analyst is told to carry on; if it keeps doing that,
the main agent takes over and explains the situation, so a turn never stops
on a half-done hand-off.
"""

import asyncio
import json
from collections.abc import Awaitable, Callable
from typing import Any, cast

from langchain.agents.middleware import (
    AgentMiddleware,
    ModelRequest,
    ModelResponse,
    hook_config,
)
from langchain_core.messages import (
    AIMessage,
    HumanMessage,
    RemoveMessage,
    SystemMessage,
    ToolMessage,
)

from src.dtest.agent.context import AnalysisState, RunContext
from src.dtest.agent.prompts import Prompt, load_prompt
from src.dtest.core import figures
from src.dtest.core.memory.service import render_for_prompt
from src.dtest.core.workflows import spec

# text-only analyst replies sent back before the main agent takes over
ANALYST_NUDGES = 2

PERSONA_TOOLS = {
    "main": {
        "ask_user",
        "read_knowledge",
        "save_memory",
        "delete_memory",
        "start_analysis",
    },
    "analyst": {
        "ask_user",
        "read_knowledge",
        "read_skill",
        "read_tool",
        "search_tools",
        "search_workflows",
        "propose_plans",
        "revise_call",
        "run_plan",
        "run_custom_code",
        "write_report",
        "save_workflow",
        "finish_analysis",
    },
}
# Tool results that only matter to the persona that asked for them.
# Knowledge skills are read by both personas, so their text stays visible
# to whichever one is active (the analyst need not re-read what main read).
PRIVATE_RESULTS = {
    "main": set(),
    "analyst": {"read_skill", "read_tool", "search_tools", "search_workflows"},
}
CODE_LEVELS = {
    1: (
        "1 (tools_only): 등록된 tool 선택과 인자 결정만 가능. "
        "run_custom_code 사용 불가."
    ),
    2: (
        "2 (tools_with_glue): tool 사이 짧은 연결 코드"
        "(컬럼 선택, 형변환, 필터)만 run_custom_code로 작성 가능."
    ),
    3: (
        "3 (tools_first): tool 우선. "
        "맞는 tool이 없거나 실패를 메울 때 새 함수를 작성 가능."
    ),
    4: (
        "4 (free_code): 코드를 자유롭게 작성 가능. 계획 제안(`propose_plans`)과 "
        "`run_plan` 없이 바로 `run_custom_code`로 분석해도 됩니다. skill과 tool은 "
        "필요할 때만 참고하고, 맞는 것이 없으면 찾느라 시간을 쓰지 말고 바로 "
        "코드를 작성하세요."
    ),
}
# step 3 of analyst.md per PLAN_RECOMMEND_MODE; {n} = PLAN_CANDIDATES
PLAN_RECOMMEND = {
    "mixed": (
        "`propose_plans` 한 번으로 계획 후보를 최대 {n}개 제안합니다. "
        "추천 워크플로우가 k개면 그것을 앞에 두고 새 계획은 최대 {n}-k개 "
        "설계합니다. 후보마다 접근이 실제로 달라야 하며(범위, 표본 방식, "
        "추가 분석 등), 다른 접근이 없으면 개수를 채우지 말고 적게 "
        "냅니다. 가장 요청에 맞는 것을 첫 번째에 둡니다."
    ),
    "recommend_first": (
        "`propose_plans` 한 번으로 계획 후보를 제안합니다. "
        "`search_workflows`가 추천 워크플로우를 찾았으면 추천 "
        "워크플로우(`workflow_id` 후보)만 먼저 제안하고 새 계획은 섞지 "
        "않습니다. 사용자가 추천을 거절하면 도구가 알려 주는 대로 등록된 "
        "워크플로우를 쓰지 말고 새 계획을 최대 {n}개 설계해 다시 "
        "제안합니다. 추천이 없으면 처음부터 새 계획을 최대 {n}개 설계해 "
        "제안합니다. 새 계획은 후보마다 접근이 실제로 달라야 하며(범위, "
        "표본 방식, 추가 분석 등), 다른 접근이 없으면 개수를 채우지 말고 "
        "적게 냅니다. 가장 요청에 맞는 것을 첫 번째에 둡니다."
    ),
}


async def _load_memory(ctx: RunContext) -> None:
    """The project memory section of the system prompt, once per claim."""
    ctx.cache["memory"] = (
        render_for_prompt(await ctx.services.memory.contents(ctx.project_id))
        if ctx.memory
        else ""
    )


class PersonaMiddleware(AgentMiddleware[AnalysisState, RunContext]):
    state_schema = AnalysisState

    def _prompt(self, name: str) -> Prompt:
        return load_prompt(name)  # read per call: edits apply at once

    async def abefore_agent(
        self, state: AnalysisState, runtime
    ) -> dict[str, Any] | None:
        await _load_memory(runtime.context)
        return {
            "active_agent": state.get("active_agent") or "main",
            "nudges": 0,
            "notice": None,
        }

    @hook_config(can_jump_to=["model"])
    async def aafter_model(
        self, state: AnalysisState, runtime
    ) -> dict[str, Any] | None:
        last = state["messages"][-1]
        if not isinstance(last, AIMessage):
            return None
        if last.tool_calls:
            if state.get("notice") or state.get("nudges"):
                return {"notice": None, "nudges": 0}
            return None
        if state.get("active_agent") != "analyst" or last.id is None:
            return None
        # The analyst answered without a tool: without this the turn ends
        # here, on a promise nobody will keep.
        nudges = state.get("nudges", 0)
        update: dict[str, Any] = {
            "messages": [RemoveMessage(id=last.id)],
            "jump_to": "model",
        }
        if nudges < ANALYST_NUDGES:
            notice = self._prompt("analyst_continue").render(last=last.text)
            return {**update, "nudges": nudges + 1, "notice": notice}
        ctx: RunContext = runtime.context
        await ctx.emit("agent_switched", {"agent": "main"})
        notice = self._prompt("main_fallback").render(last=last.text)
        return {
            **update,
            "active_agent": "main",
            "nudges": 0,
            "notice": notice,
        }

    async def aafter_agent(
        self, state: AnalysisState, runtime
    ) -> dict[str, Any] | None:
        return {
            "active_agent": "main"
        }  # every new user turn starts with the main agent

    async def awrap_model_call(
        self,
        request: ModelRequest[RunContext],
        handler: Callable[
            [ModelRequest[RunContext]], Awaitable[ModelResponse]
        ],
    ) -> ModelResponse:
        ctx = request.runtime.context
        if "memory" not in ctx.cache:
            # resumed after an interrupt: before_agent ran in another claim,
            # whose RunContext (and cache) is gone
            await _load_memory(ctx)
        persona = request.state.get("active_agent") or "main"
        prompt = self._prompt(persona)
        allowed = set(PERSONA_TOOLS[persona])
        if ctx.code_level < 2:
            allowed.discard("run_custom_code")
        if not ctx.memory:
            allowed -= {"save_memory", "delete_memory"}
        indexes = {
            root: ctx.services.skills(root).index() for root in prompt.skills
        }
        system = prompt.render(
            skills="\n\n".join(indexes.values()) or "없음",
            # one list per root, for prompts that show them separately
            **{
                f"{root}_skills": idx or "없음"
                for root, idx in indexes.items()
            },
            code_level=CODE_LEVELS[ctx.code_level],
            plan=_plan_status(cast(AnalysisState, request.state)),
            plan_recommend=plan_recommend(ctx.services.settings),
        )
        extras = [
            f"# 프로젝트 지침 (사용자가 작성)\n{ctx.project_prompt}"
            if ctx.project_prompt
            else "",
            ctx.cache.get("memory", ""),
        ]
        system = "\n\n".join([system, *filter(None, extras)])
        kind = "planning" if persona == "analyst" else "answering"
        async with ctx.activity(kind):
            return await handler(
                request.override(
                    system_message=SystemMessage(system),
                    tools=[
                        t
                        for t in request.tools
                        if getattr(t, "name", None) in allowed
                    ],
                    messages=[
                        *await _with_figures(
                            await _with_images(
                                _isolate(request.messages, persona), ctx
                            ),
                            ctx,
                        ),
                        *_notice(request.state),
                    ],
                )
            )


def plan_recommend(settings: Any) -> str:
    """Step 3 of the analyst prompt for this PLAN_RECOMMEND_MODE."""
    return PLAN_RECOMMEND[settings.plan_recommend_mode].replace(
        "{n}", str(settings.plan_candidates)
    )


async def _with_images(messages: list, ctx: RunContext) -> list:
    """Image references in user turns -> image data for this model call.

    The checkpoint keeps only ``{"type": "image", "file_id": <image id>}``.
    Images of the last ``image_context_turns`` user turns are sent when the
    model accepts images; older ones (or a text-only model) get a short
    text placeholder instead.
    """
    settings = ctx.services.settings
    spec = settings.model(ctx.model)
    vision = bool(spec and spec.vision)
    turns = [i for i, m in enumerate(messages) if isinstance(m, HumanMessage)]
    recent = set(turns[-settings.image_context_turns :])
    out = []
    for i, message in enumerate(messages):
        content = message.content
        if not isinstance(message, HumanMessage) or not isinstance(
            content, list
        ):
            out.append(message)
            continue
        blocks: list[Any] = []
        for block in content:
            if not (
                isinstance(block, dict)
                and block.get("type") == "image"
                and block.get("file_id")
            ):
                blocks.append(block)
                continue
            name = (block.get("extras") or {}).get("name") or "이미지"
            data = (
                await _image_data(ctx, block["file_id"])
                if vision and i in recent
                else None
            )
            if data:
                blocks.append(
                    {
                        "type": "image",
                        "base64": data,
                        "mime_type": block.get("mime_type"),
                    }
                )
            else:
                blocks.append({"type": "text", "text": f"[이미지: {name}]"})
        out.append(message.model_copy(update={"content": blocks}))
    return out


async def _image_data(ctx: RunContext, image_id: str) -> str | None:
    cache = ctx.cache.setdefault("images", {})
    if image_id not in cache:
        image = await ctx.services.images.get(image_id)
        cache[image_id] = (
            await asyncio.to_thread(ctx.services.images.read_base64, image)
            if image is not None and image.session_id == ctx.session_id
            else None
        )
    return cache[image_id]


FIGURES_NOTE = (
    "[직전 도구 결과의 그림입니다. 다음 Step을 정할 때 분포, 추세, "
    "이상치 같은 경향의 근거로 참고하세요. 수치는 도구 결과 텍스트를 "
    "기준으로 합니다.]"
)


async def _with_figures(messages: list, ctx: RunContext) -> list:
    """The latest tool results' figures, for a vision model, this call only.

    When the model is called right after tool results (the messages end
    with them) and those results drew figures (``artifact["figures"]``,
    agent.tools.analysis), a user message with up to AGENT_TOOL_IMAGES of
    them follows: a tool message cannot carry images on the OpenAI API.
    The next call no longer ends with those results, so they are sent once.
    A text model, or AGENT_TOOL_IMAGES 0, gets the messages unchanged.
    """
    settings = ctx.services.settings
    count = figures.limit(settings, ctx.model, settings.agent_tool_images)
    if count <= 0:
        return messages
    tail = []
    for message in reversed(messages):
        if not isinstance(message, ToolMessage):
            break
        tail.append(message)
    steps: dict[str, list[str]] = {}  # call label -> its figures, in order
    for message in reversed(tail):
        artifact = message.artifact
        for label, path in (
            artifact.get("figures") or [] if isinstance(artifact, dict) else []
        ):
            steps.setdefault(str(label), []).append(str(path))
    chosen = figures.pick(list(steps.items()), count)
    if not chosen:
        return messages
    loaded = await asyncio.to_thread(
        figures.load, ctx.services.storage, chosen
    )
    if not loaded:
        return messages
    return [
        *messages,
        HumanMessage(
            [{"type": "text", "text": FIGURES_NOTE}, *figures.blocks(loaded)]
        ),
    ]


def _notice(state: Any) -> list[HumanMessage]:
    notice = state.get("notice")
    return [HumanMessage(notice)] if notice else []


def _plan_status(state: AnalysisState) -> str:
    plan, execution = state.get("plan"), state.get("execution")
    if not plan or not plan.get("document"):
        return "승인된 계획 없음"
    calls = {
        f"#{i} {c.tool}": plan["calls"][c.key]["status"]
        for i, c in enumerate(spec.calls(plan["document"]))
    }
    kernel = (
        "살아 있음(변수 재사용 가능)"
        if execution and execution.get("alive")
        else "없음(다음 실행 시 새 커널)"
    )
    status = json.dumps(calls, ensure_ascii=False)
    mode = {
        "static": "static (등록된 워크플로우: 정의대로 한 번 실행, 개입 없음)",
        "adaptive": "adaptive (등록된 워크플로우: 조건부 호출만 결정)",
    }.get(plan.get("mode") or "", "에이전트 계획")
    return (
        f"계획: {plan['title']}\n실행 방식: {mode}\n"
        f"호출 상태: {status}\n커널: {kernel}"
    )


def _isolate(messages: list, persona: str) -> list:
    hidden_tools = set().union(
        *(names for p, names in PRIVATE_RESULTS.items() if p != persona)
    )
    hidden_ids = {
        call["id"]
        for m in messages
        if isinstance(m, AIMessage)
        for call in m.tool_calls
        if call["name"] in hidden_tools
    }
    out = []
    for m in messages:
        if isinstance(m, ToolMessage) and m.tool_call_id in hidden_ids:
            m = m.model_copy(
                update={"content": "(다른 담당자가 참고한 자료라 생략)"}
            )
        out.append(m)
    return out
