"""The built-in analysis flow: 20 cells of an ordinary pandas session.

One kernel runs them in order and each uses what the ones before left
behind (``df`` and the tables made from it), as an agent's analysis does.
The data is made in the kernel (``ROWS`` rows, seeded), so nothing has to
exist in the target environment besides pandas and numpy.
"""

STEPS = [
    # 0: imports
    "import json\n"
    "import numpy as np\n"
    "import pandas as pd\n"
    "print(pd.__version__, np.__version__)",
    # 1: load (here: make) the data
    "rng = np.random.default_rng(42)\n"
    "n = ROWS\n"
    "df = pd.DataFrame({\n"
    "    'order_id': np.arange(n),\n"
    "    'ordered_at': pd.Timestamp('2026-01-01')\n"
    "    + pd.to_timedelta(rng.integers(0, 365 * 24 * 60, n), unit='min'),\n"
    "    'region': rng.choice(\n"
    "        ['seoul', 'busan', 'daegu', 'incheon', 'gwangju'], n),\n"
    "    'category': rng.choice(\n"
    "        ['A', 'B', 'C', 'D'], n, p=[0.4, 0.3, 0.2, 0.1]),\n"
    "    'customer_id': rng.integers(0, max(n // 20, 1), n),\n"
    "    'quantity': rng.integers(1, 10, n),\n"
    "    'unit_price': rng.gamma(2.0, 15000.0, n).round(-1),\n"
    "    'discount': rng.choice([0.0, 0.05, 0.1, 0.2], n),\n"
    "})\n"
    "df.loc[rng.random(n) < 0.03, 'unit_price'] = np.nan\n"
    "df.loc[rng.random(n) < 0.02, 'region'] = None\n"
    "print(df.shape)",
    # 2: structure
    "print(df.dtypes)\nprint(df.memory_usage(deep=True).sum())",
    # 3: a first look
    "print(df.head(10).to_string())",
    # 4: missing values
    "missing = df.isna().sum()\nprint(missing[missing > 0])",
    # 5: fill them
    "df['unit_price'] = df['unit_price'].fillna(\n"
    "    df.groupby('category')['unit_price'].transform('median'))\n"
    "df['region'] = df['region'].fillna('unknown')\n"
    "print(int(df.isna().sum().sum()))",
    # 6: descriptive statistics
    "print(df[['quantity', 'unit_price', 'discount']].describe().to_string())",
    # 7: a derived column
    "df['amount'] = df['quantity'] * df['unit_price'] * (1 - df['discount'])\n"
    "print(round(float(df['amount'].sum()), 2))",
    # 8: date parts
    "df['month'] = df['ordered_at'].dt.to_period('M').astype(str)\n"
    "df['weekday'] = df['ordered_at'].dt.dayofweek\n"
    "df['hour'] = df['ordered_at'].dt.hour\n"
    "print(df[['month', 'weekday', 'hour']].nunique().to_dict())",
    # 9: a filter
    "big = df[df['amount'] > df['amount'].quantile(0.9)]\n"
    "print(len(big), round(float(big['amount'].mean()), 2))",
    # 10: group and aggregate
    "by_region = df.groupby('region').agg(\n"
    "    orders=('order_id', 'count'),\n"
    "    amount=('amount', 'sum'),\n"
    "    mean_amount=('amount', 'mean'),\n"
    ").sort_values('amount', ascending=False)\n"
    "print(by_region.round(1).to_string())",
    # 11: a pivot table
    "pivot = df.pivot_table(index='region', columns='category',\n"
    "                       values='amount', aggfunc='sum', fill_value=0)\n"
    "print(pivot.round(0).to_string())",
    # 12: a monthly series
    "monthly = df.set_index('ordered_at')['amount'].resample('MS').sum()\n"
    "print(monthly.round(0).to_string())",
    # 13: a rolling mean over days
    "daily = df.set_index('ordered_at')['amount'].resample('D').sum()\n"
    "rolling = daily.rolling(7, min_periods=1).mean()\n"
    "print(rolling.tail(5).round(0).to_string())",
    # 14: correlations
    "print(df[['quantity', 'unit_price', 'discount', 'amount', 'hour']]\n"
    "      .corr().round(3).to_string())",
    # 15: outliers by z-score
    "z = (df['amount'] - df['amount'].mean()) / df['amount'].std()\n"
    "outliers = df[z.abs() > 3]\n"
    "print(len(outliers), round(len(outliers) / len(df) * 100, 2))",
    # 16: bins
    "df['amount_band'] = pd.qcut(df['amount'], 5,\n"
    "                            labels=['Q1', 'Q2', 'Q3', 'Q4', 'Q5'])\n"
    "print(df['amount_band'].value_counts().sort_index().to_string())",
    # 17: a join with a table per customer
    "customers = df.groupby('customer_id').agg(\n"
    "    first_order=('ordered_at', 'min'),\n"
    "    lifetime=('amount', 'sum'),\n"
    ").reset_index()\n"
    "joined = df.merge(customers, on='customer_id', how='left')\n"
    "joined['share'] = joined['amount'] / joined['lifetime']\n"
    "print(joined.shape, round(float(joined['share'].mean()), 4))",
    # 18: a linear fit
    "x = np.column_stack([np.ones(len(df)), df['quantity'], df['discount']])\n"
    "coef, *_ = np.linalg.lstsq(x, df['amount'].to_numpy(), rcond=None)\n"
    "print(np.round(coef, 2).tolist())",
    # 19: the summary an agent would report
    "summary = {\n"
    "    'rows': int(len(df)),\n"
    "    'total_amount': round(float(df['amount'].sum()), 2),\n"
    "    'top_region': str(by_region.index[0]),\n"
    "    'best_month': str(monthly.idxmax().date()),\n"
    "    'outliers': int(len(outliers)),\n"
    "}\n"
    "print(json.dumps(summary, ensure_ascii=False))",
]
