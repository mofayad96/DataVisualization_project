"""
Compute KPIs from sales_data.csv and write a summary report.
"""
import csv
from collections import defaultdict, Counter
from datetime import datetime
import os

CSV_PATH = "sales_data.csv"
REPORT_PATH = "kpi_report.txt"

def to_float(x):
    try:
        return float(x)
    except Exception:
        return 0.0

rows = []
with open(CSV_PATH, newline='', encoding='utf-8') as f:
    reader = csv.DictReader(f)
    for r in reader:
        rows.append(r)

num_orders = len(rows)

total_sales_raw = 0.0
total_sales_after_discount = 0.0
total_profit = 0.0
sales_by_region = defaultdict(float)
sales_by_category = defaultdict(float)
payment_methods = Counter()
customer_types = Counter()

for r in rows:
    qty = to_float(r.get('Quantity_Sold', 0))
    unit_cost = to_float(r.get('Unit_Cost', 0))
    unit_price = to_float(r.get('Unit_Price', 0))
    discount = to_float(r.get('Discount', 0))
    sales_amount = to_float(r.get('Sales_Amount', 0))

    revenue_raw = unit_price * qty
    revenue_after = revenue_raw * (1 - discount)
    profit = (unit_price - unit_cost) * qty

    total_sales_raw += revenue_raw
    total_sales_after_discount += revenue_after
    total_profit += profit

    region = r.get('Region', 'Unknown')
    cat = r.get('Product_Category', 'Unknown')
    pm = r.get('Payment_Method', 'Unknown')
    ct = r.get('Customer_Type', 'Unknown')

    sales_by_region[region] += sales_amount if sales_amount else revenue_after
    sales_by_category[cat] += sales_amount if sales_amount else revenue_after
    payment_methods[pm] += 1
    customer_types[ct] += 1

avg_sales_per_txn = (total_sales_after_discount / num_orders) if num_orders else 0.0

# Top items
top_region = max(sales_by_region.items(), key=lambda x: x[1]) if sales_by_region else (None,0)
top_category = max(sales_by_category.items(), key=lambda x: x[1]) if sales_by_category else (None,0)

report_lines = []
report_lines.append(f"Number of Orders: {num_orders}")
report_lines.append(f"Total Sales (raw unit_price*qty): {total_sales_raw:,.2f}")
report_lines.append(f"Total Sales (after discounts): {total_sales_after_discount:,.2f}")
report_lines.append(f"Total Profit (unit_margin*qty): {total_profit:,.2f}")
report_lines.append(f"Average Sales per Transaction: {avg_sales_per_txn:,.2f}")
report_lines.append("")
report_lines.append("Sales by Region:")
for r, v in sorted(sales_by_region.items(), key=lambda x: -x[1]):
    report_lines.append(f"  - {r}: {v:,.2f}")
report_lines.append("")
report_lines.append("Sales by Product Category:")
for c, v in sorted(sales_by_category.items(), key=lambda x: -x[1]):
    report_lines.append(f"  - {c}: {v:,.2f}")
report_lines.append("")
report_lines.append("Customer Distribution:")
for k, v in customer_types.items():
    pct = (v/num_orders)*100 if num_orders else 0
    report_lines.append(f"  - {k}: {v} ({pct:.1f}%)")
report_lines.append("")
report_lines.append("Payment Methods Distribution:")
for k, v in payment_methods.items():
    pct = (v/num_orders)*100 if num_orders else 0
    report_lines.append(f"  - {k}: {v} ({pct:.1f}%)")

with open(REPORT_PATH, 'w', encoding='utf-8') as f:
    f.write('\n'.join(report_lines))

print('\n'.join(report_lines))
print(f"\nWrote report to {os.path.abspath(REPORT_PATH)}")
