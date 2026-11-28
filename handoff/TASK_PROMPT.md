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
opening,room,width_in,height_in,door_material,frame_material,fire_rating,hardware_set,leaves,hardware_cost_usd
101,Conference 8,42,84,Wood,Hollow Metal,20 MIN,HW-4,1,830
102,Lobby 3,42,84,Wood,Hollow Metal,NR,HW-2,1,425
103,Records 6,36,84,Wood,Hollow Metal,20 MIN,HW-2,1,530
104,Electrical 6,42,84,Wood,Hollow Metal,45 MIN,HW-5,1,1055
105,Office 9,42,84,Wood,Hollow Metal,NR,HW-3,1,580
106,Supply 3,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,740
107,Janitor 5,42,96,Hollow Metal,Hollow Metal,NR,HW-1,1,285
108,Break Room 2,36,84,Wood,Hollow Metal,NR,HW-1,1,345
109,Records 3,36,84,Wood,Hollow Metal,NR,HW-1,1,285
110,Electrical 5,42,84,Wood,Hollow Metal,NR,HW-3,1,625
111,Workroom 1,60,96,Hollow Metal,Hollow Metal,90 MIN,HW-6,2,2268
112,Stair 5,42,84,Hollow Metal,Hollow Metal,90 MIN,HW-6,1,1415
113,Supply 9,60,96,Wood,Hollow Metal,45 MIN,HW-4,2,1258
114,Supply 3,72,84,Wood,Hollow Metal,20 MIN,HW-4,2,1333
115,Lab 1,42,84,Wood,Hollow Metal,20 MIN,HW-3,1,610
116,Electrical 2,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-5,1,1010
117,Vestibule 6,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-5,1,1040
118,Janitor 9,36,84,Wood,Hollow Metal,NR,HW-1,1,390
119,Break Room 3,42,84,Wood,Hollow Metal,NR,HW-3,1,625
120,Records 2,72,96,Wood,Hollow Metal,45 MIN,HW-4,2,1363
121,Office 3,36,84,Hollow Metal,Hollow Metal,20 MIN,HW-3,1,670
122,Electrical 3,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,785
123,Janitor 6,36,84,Wood,Hollow Metal,45 MIN,HW-5,1,1025
124,Break Room 4,60,84,Hollow Metal,Hollow Metal,45 MIN,HW-4,2,1273
125,Lab 3,36,96,Hollow Metal,Hollow Metal,20 MIN,HW-4,1,740
126,Janitor 1,72,84,Wood,Hollow Metal,NR,HW-3,2,961
127,Vestibule 4,36,96,Hollow Metal,Hollow Metal,20 MIN,HW-3,1,655
128,Exam Room 8,36,96,Hollow Metal,Hollow Metal,45 MIN,HW-4,1,755
129,Records 8,72,84,Wood,Hollow Metal,NR,HW-1,2,485
130,Restroom 9,36,84,Wood,Hollow Metal,NR,HW-1,1,315
131,Waiting 6,36,84,Wood,Hollow Metal,NR,HW-2,1,455
132,Office 4,42,84,Hollow Metal,Hollow Metal,NR,HW-1,1,300
133,Supply 7,72,84,Wood,Hollow Metal,NR,HW-1,2,500
134,Break Room 7,42,84,Hollow Metal,Hollow Metal,NR,HW-2,1,425
135,Storage 6,36,96,Hollow Metal,Hollow Metal,45 MIN,HW-5,1,1055
136,Waiting 1,72,96,Hollow Metal,Hollow Metal,90 MIN,HW-6,2,2358
137,Records 9,72,84,Wood,Hollow Metal,45 MIN,HW-4,2,1378
138,Workroom 6,36,96,Hollow Metal,Hollow Metal,20 MIN,HW-4,1,740
139,Stair 1,36,84,Wood,Hollow Metal,NR,HW-1,1,360
140,Vestibule 2,36,84,Hollow Metal,Hollow Metal,20 MIN,HW-4,1,815
```
