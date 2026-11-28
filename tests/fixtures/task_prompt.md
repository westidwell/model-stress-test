Below is a door schedule for a building, as CSV. Each row is one door opening.

Summarize it into exactly four markdown tables, in this order, with these exact column headers:

**Table 1: By fire rating and hardware set.** One row for every combination of `fire_rating` and `hardware_set` that appears in the data. Do not add rows for combinations that do not appear.

| Fire Rating | Hardware Set | Openings | Leaves | Hardware Cost |

**Table 2: By fire rating.** One row per fire rating.

| Fire Rating | Openings | Leaves | Hardware Cost |

**Table 3: By hardware set.** One row per hardware set.

| Hardware Set | Openings | Leaves | Hardware Cost |

**Table 4: Grand total.** One row.

| Openings | Leaves | Hardware Cost |

How to count:
- Openings = number of rows in the group.
- Leaves = sum of the `leaves` column for the group.
- Hardware Cost = sum of the `hardware_cost_usd` column for the group, in whole dollars.

Do not add subtotal or total rows inside Tables 1, 2, or 3. Write nothing except the four tables and their titles.

```csv
{{CSV}}
```
