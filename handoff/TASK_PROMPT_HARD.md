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
101,Exam Room 2,36,96,Hollow Metal,Hollow Metal,45 MIN,HW-8,1,1815
102,Janitor 9,36,84,Wood,Hollow Metal,45 MIN,HW-6,1,1400
103,Janitor 3,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-12,1,2965
104,Supply 2,36,84,Wood,Hollow Metal,60 MIN,HW-8,1,1735
105,Restroom 3,72,84,Hollow Metal,Hollow Metal,45 MIN,HW-8,2,2971
106,Janitor 6,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-8,1,1815
107,Supply 1,72,84,Wood,Hollow Metal,NR,HW-5,2,1736
108,Lab 3,36,96,Wood,Hollow Metal,60 MIN,HW-8,1,1790
109,Exam Room 2,36,84,Hollow Metal,Hollow Metal,60 MIN,HW-10,1,2305
110,Storage 2,36,84,Wood,Hollow Metal,NR,HW-3,1,610
111,Lobby 4,36,84,Wood,Hollow Metal,20 MIN,HW-6,1,1380
112,Exam Room 3,36,84,Wood,Hollow Metal,NR,HW-3,1,590
113,Exam Room 6,60,84,Hollow Metal,Hollow Metal,20 MIN,HW-6,2,2348
114,Restroom 8,36,84,Wood,Hollow Metal,45 MIN,HW-7,1,1560
115,Lab 7,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-11,1,2690
116,Lab 5,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-9,1,2035
117,Storage 2,72,84,Wood,Hollow Metal,20 MIN,HW-6,2,2293
118,Lab 7,36,84,Wood,Hollow Metal,NR,HW-1,1,285
119,Workroom 6,36,84,Wood,Hollow Metal,20 MIN,HW-6,1,1360
120,Restroom 2,36,96,Wood,Hollow Metal,NR,HW-1,1,380
121,Lab 4,36,84,Wood,Hollow Metal,NR,HW-3,1,645
122,Lobby 1,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-10,1,2315
123,Electrical 5,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-8,1,1800
124,Vestibule 7,42,96,Wood,Hollow Metal,60 MIN,HW-8,1,1800
125,Electrical 5,36,84,Wood,Hollow Metal,NR,HW-5,1,1010
126,Lobby 2,36,96,Hollow Metal,Hollow Metal,90 MIN,HW-11,1,2595
127,Conference 1,36,84,Hollow Metal,Hollow Metal,60 MIN,HW-10,1,2265
128,Workroom 5,36,84,Wood,Hollow Metal,NR,HW-4,1,860
129,Exam Room 4,36,84,Wood,Hollow Metal,45 MIN,HW-6,1,1430
130,Restroom 3,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-8,1,1755
131,Waiting 9,36,84,Wood,Hollow Metal,NR,HW-6,1,1345
132,Corridor 6,36,84,Wood,Hollow Metal,60 MIN,HW-8,1,1785
133,Workroom 8,36,84,Hollow Metal,Hollow Metal,60 MIN,HW-9,1,1960
134,Stair 3,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-12,1,2965
135,Vestibule 3,36,96,Wood,Hollow Metal,NR,HW-4,1,805
136,Conference 5,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,790
137,Supply 6,36,84,Wood,Hollow Metal,NR,HW-3,1,670
138,Stair 7,36,84,Wood,Hollow Metal,NR,HW-4,1,780
139,Workroom 5,42,84,Wood,Hollow Metal,45 MIN,HW-9,1,2010
140,Stair 9,36,96,Wood,Hollow Metal,20 MIN,HW-3,1,680
141,Exam Room 1,72,96,Wood,Hollow Metal,NR,HW-1,2,600
142,Exam Room 5,36,96,Wood,Hollow Metal,NR,HW-2,1,515
143,Stair 6,72,96,Wood,Hollow Metal,45 MIN,HW-9,2,3452
144,Restroom 8,42,84,Wood,Hollow Metal,60 MIN,HW-8,1,1750
145,Restroom 2,72,84,Wood,Hollow Metal,20 MIN,HW-4,2,1348
146,Storage 4,36,84,Wood,Hollow Metal,NR,HW-2,1,530
147,Lab 9,36,84,Wood,Hollow Metal,NR,HW-6,1,1445
148,Restroom 1,36,84,Wood,Hollow Metal,NR,HW-3,1,660
149,Vestibule 4,36,84,Hollow Metal,Hollow Metal,20 MIN,HW-6,1,1435
150,Break Room 1,36,84,Wood,Hollow Metal,NR,HW-4,1,785
151,Restroom 8,72,84,Wood,Hollow Metal,45 MIN,HW-9,2,3342
152,Records 1,36,84,Wood,Hollow Metal,20 MIN,HW-3,1,600
153,Workroom 2,36,96,Wood,Hollow Metal,NR,HW-3,1,570
154,Corridor 7,42,84,Wood,Hollow Metal,60 MIN,HW-10,1,2310
155,Restroom 9,36,84,Wood,Hollow Metal,NR,HW-5,1,1035
156,Exam Room 4,36,84,Hollow Metal,Hollow Metal,NR,HW-3,1,635
157,Lab 7,36,84,Hollow Metal,Hollow Metal,NR,HW-3,1,660
158,Exam Room 1,36,84,Wood,Hollow Metal,20 MIN,HW-7,1,1570
159,Conference 3,36,96,Wood,Hollow Metal,20 MIN,HW-7,1,1585
160,Mechanical 5,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,755
161,Corridor 3,36,84,Wood,Hollow Metal,NR,HW-4,1,760
162,Conference 5,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,780
163,Lab 2,36,84,Wood,Hollow Metal,60 MIN,HW-8,1,1800
164,Lobby 3,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,815
165,Office 3,36,84,Wood,Hollow Metal,20 MIN,HW-7,1,1600
166,Exam Room 4,36,84,Wood,Hollow Metal,20 MIN,HW-3,1,675
167,Office 9,36,96,Hollow Metal,Hollow Metal,90 MIN,HW-12,1,2960
168,Electrical 7,42,84,Hollow Metal,Hollow Metal,90 MIN,HW-10,1,2320
169,Office 5,42,84,Wood,Hollow Metal,NR,HW-4,1,770
170,Server Room 8,72,84,Wood,Hollow Metal,NR,HW-3,2,1036
171,Server Room 6,42,84,Wood,Hollow Metal,NR,HW-3,1,570
172,Records 6,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-9,1,2015
173,Server Room 9,42,84,Hollow Metal,Hollow Metal,NR,HW-6,1,1440
174,Electrical 5,42,84,Wood,Hollow Metal,NR,HW-5,1,1015
175,Break Room 5,72,84,Hollow Metal,Hollow Metal,NR,HW-2,2,782
176,Conference 2,36,84,Wood,Hollow Metal,NR,HW-6,1,1360
177,Restroom 9,36,96,Hollow Metal,Hollow Metal,NR,HW-4,1,785
178,Waiting 5,36,84,Wood,Hollow Metal,NR,HW-6,1,1370
179,Lobby 9,36,84,Wood,Hollow Metal,NR,HW-1,1,345
180,Stair 9,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-10,1,2280
181,Records 5,36,84,Wood,Hollow Metal,NR,HW-1,1,320
182,Waiting 4,36,84,Wood,Hollow Metal,NR,HW-6,1,1380
183,Office 9,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-12,1,2950
184,Lobby 7,36,84,Hollow Metal,Hollow Metal,NR,HW-4,1,840
185,Lobby 9,36,84,Wood,Hollow Metal,45 MIN,HW-6,1,1395
186,Waiting 3,36,84,Hollow Metal,Hollow Metal,20 MIN,HW-3,1,575
187,Janitor 4,36,84,Wood,Hollow Metal,NR,HW-2,1,460
188,Conference 2,36,84,Wood,Hollow Metal,45 MIN,HW-9,1,2015
189,Electrical 5,42,84,Wood,Hollow Metal,NR,HW-1,1,370
190,Lab 4,72,96,Wood,Hollow Metal,NR,HW-6,2,2328
191,Conference 9,36,84,Wood,Hollow Metal,45 MIN,HW-8,1,1795
192,Supply 5,72,96,Hollow Metal,Hollow Metal,NR,HW-2,2,722
193,Lab 6,36,84,Wood,Hollow Metal,NR,HW-4,1,845
194,Lab 8,72,84,Hollow Metal,Hollow Metal,60 MIN,HW-10,2,3920
195,Waiting 8,36,84,Hollow Metal,Hollow Metal,20 MIN,HW-7,1,1500
196,Waiting 8,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-9,1,2040
197,Mechanical 7,36,84,Wood,Hollow Metal,NR,HW-3,1,655
198,Supply 8,42,84,Hollow Metal,Hollow Metal,45 MIN,HW-7,1,1535
199,Server Room 8,72,84,Wood,Hollow Metal,20 MIN,HW-3,2,1036
200,Workroom 7,42,84,Hollow Metal,Hollow Metal,NR,HW-1,1,290
201,Records 7,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-9,1,1960
202,Lobby 2,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,840
203,Stair 6,72,96,Hollow Metal,Hollow Metal,20 MIN,HW-5,2,1771
204,Break Room 8,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,775
205,Restroom 5,36,96,Wood,Hollow Metal,NR,HW-2,1,460
206,Restroom 1,42,84,Wood,Hollow Metal,60 MIN,HW-9,1,1965
207,Storage 4,36,84,Wood,Hollow Metal,45 MIN,HW-9,1,2060
208,Reception 8,42,84,Wood,Hollow Metal,NR,HW-5,1,985
209,Supply 5,72,84,Wood,Hollow Metal,NR,HW-6,2,2318
210,Mechanical 4,42,84,Hollow Metal,Hollow Metal,NR,HW-1,1,285
211,Storage 5,36,84,Wood,Hollow Metal,60 MIN,HW-9,1,1960
212,Break Room 1,60,84,Hollow Metal,Hollow Metal,NR,HW-2,2,812
213,Conference 3,42,84,Wood,Hollow Metal,20 MIN,HW-4,1,775
214,Storage 2,72,84,Hollow Metal,Hollow Metal,20 MIN,HW-4,2,1358
215,Conference 1,72,84,Wood,Hollow Metal,60 MIN,HW-8,2,2961
216,Lab 2,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-9,1,1990
217,Stair 9,42,84,Hollow Metal,Hollow Metal,90 MIN,HW-12,1,3030
218,Electrical 6,72,96,Wood,Hollow Metal,60 MIN,HW-8,2,2916
219,Janitor 7,72,84,Wood,Hollow Metal,NR,HW-2,2,757
220,Mechanical 7,36,84,Wood,Hollow Metal,NR,HW-4,1,770
221,Electrical 1,42,84,Hollow Metal,Hollow Metal,NR,HW-5,1,1080
222,Restroom 1,60,84,Hollow Metal,Hollow Metal,NR,HW-4,2,1353
223,Supply 4,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-8,1,1750
224,Janitor 3,36,84,Hollow Metal,Hollow Metal,20 MIN,HW-5,1,995
225,Workroom 2,36,84,Wood,Hollow Metal,NR,HW-1,1,320
226,Corridor 6,60,84,Wood,Hollow Metal,60 MIN,HW-10,2,3880
227,Conference 8,36,84,Hollow Metal,Hollow Metal,20 MIN,HW-7,1,1570
228,Stair 5,36,96,Hollow Metal,Hollow Metal,NR,HW-6,1,1410
229,Server Room 5,36,84,Wood,Hollow Metal,45 MIN,HW-9,1,1990
230,Exam Room 2,36,96,Hollow Metal,Hollow Metal,NR,HW-3,1,665
231,Office 3,42,84,Wood,Hollow Metal,20 MIN,HW-6,1,1400
232,Janitor 5,36,84,Wood,Hollow Metal,20 MIN,HW-3,1,615
233,Conference 8,72,84,Wood,Hollow Metal,60 MIN,HW-8,2,2926
234,Workroom 1,72,84,Wood,Hollow Metal,NR,HW-1,2,595
235,Restroom 5,36,96,Hollow Metal,Hollow Metal,60 MIN,HW-9,1,1975
236,Mechanical 9,42,84,Hollow Metal,Hollow Metal,NR,HW-6,1,1435
237,Lobby 4,42,84,Wood,Hollow Metal,45 MIN,HW-7,1,1565
238,Corridor 9,36,96,Hollow Metal,Hollow Metal,NR,HW-1,1,355
239,Storage 9,36,84,Wood,Hollow Metal,45 MIN,HW-8,1,1755
240,Reception 6,36,84,Wood,Hollow Metal,45 MIN,HW-9,1,2005
241,Records 6,36,84,Wood,Hollow Metal,20 MIN,HW-3,1,655
242,Conference 6,72,84,Hollow Metal,Hollow Metal,NR,HW-6,2,2253
243,Vestibule 1,42,84,Hollow Metal,Hollow Metal,NR,HW-6,1,1445
244,Vestibule 3,72,84,Wood,Hollow Metal,60 MIN,HW-9,2,3342
245,Break Room 8,36,96,Wood,Hollow Metal,45 MIN,HW-9,1,2010
246,Server Room 2,36,96,Hollow Metal,Hollow Metal,20 MIN,HW-6,1,1355
247,Electrical 8,36,84,Hollow Metal,Hollow Metal,NR,HW-3,1,645
248,Break Room 3,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,845
249,Restroom 2,36,84,Wood,Hollow Metal,20 MIN,HW-7,1,1505
250,Office 5,72,84,Hollow Metal,Hollow Metal,60 MIN,HW-9,2,3447
251,Corridor 3,42,84,Wood,Hollow Metal,NR,HW-5,1,1040
252,Break Room 2,42,84,Hollow Metal,Hollow Metal,90 MIN,HW-11,1,2590
253,Waiting 2,72,84,Hollow Metal,Hollow Metal,90 MIN,HW-10,2,3850
254,Lobby 1,36,84,Wood,Hollow Metal,20 MIN,HW-5,1,1005
255,Workroom 9,36,84,Wood,Hollow Metal,NR,HW-4,1,765
256,Lobby 4,36,96,Hollow Metal,Hollow Metal,20 MIN,HW-6,1,1410
257,Server Room 2,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-12,1,2970
258,Supply 7,36,84,Wood,Hollow Metal,20 MIN,HW-7,1,1515
259,Lab 5,42,84,Hollow Metal,Hollow Metal,45 MIN,HW-7,1,1565
260,Conference 7,36,96,Wood,Hollow Metal,NR,HW-4,1,740
261,Exam Room 2,72,84,Hollow Metal,Hollow Metal,20 MIN,HW-7,2,2593
262,Stair 3,36,84,Wood,Hollow Metal,45 MIN,HW-8,1,1810
263,Stair 6,60,84,Hollow Metal,Hollow Metal,NR,HW-6,2,2333
264,Vestibule 1,42,84,Wood,Hollow Metal,45 MIN,HW-7,1,1525
265,Waiting 2,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,805
266,Conference 4,36,84,Hollow Metal,Hollow Metal,NR,HW-4,1,825
267,Mechanical 5,42,84,Hollow Metal,Hollow Metal,20 MIN,HW-4,1,780
268,Lab 9,42,84,Hollow Metal,Hollow Metal,20 MIN,HW-5,1,1040
269,Server Room 1,72,84,Wood,Hollow Metal,45 MIN,HW-8,2,2946
270,Mechanical 5,72,84,Hollow Metal,Hollow Metal,90 MIN,HW-10,2,3855
271,Exam Room 8,60,84,Wood,Hollow Metal,NR,HW-4,2,1378
272,Supply 3,36,84,Wood,Hollow Metal,45 MIN,HW-7,1,1490
273,Restroom 1,72,84,Hollow Metal,Hollow Metal,20 MIN,HW-5,2,1676
274,Lab 7,42,84,Hollow Metal,Hollow Metal,20 MIN,HW-3,1,615
275,Waiting 7,42,84,Hollow Metal,Hollow Metal,20 MIN,HW-4,1,775
276,Lab 2,36,84,Hollow Metal,Hollow Metal,NR,HW-1,1,335
277,Office 8,36,84,Wood,Hollow Metal,45 MIN,HW-7,1,1535
278,Restroom 1,42,96,Wood,Hollow Metal,20 MIN,HW-7,1,1570
279,Storage 7,42,84,Hollow Metal,Hollow Metal,NR,HW-1,1,310
280,Electrical 1,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-10,1,2330
281,Electrical 4,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-8,1,1730
282,Mechanical 4,36,84,Wood,Hollow Metal,NR,HW-3,1,615
283,Storage 8,36,84,Hollow Metal,Hollow Metal,20 MIN,HW-4,1,750
284,Workroom 9,36,84,Wood,Hollow Metal,60 MIN,HW-9,1,1995
285,Server Room 5,36,84,Wood,Hollow Metal,NR,HW-3,1,590
286,Exam Room 7,36,84,Hollow Metal,Hollow Metal,60 MIN,HW-8,1,1770
287,Lab 1,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-9,1,2000
288,Server Room 6,36,84,Hollow Metal,Hollow Metal,20 MIN,HW-7,1,1520
289,Lab 5,36,96,Wood,Hollow Metal,45 MIN,HW-7,1,1575
290,Vestibule 5,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-12,1,3065
291,Office 5,36,84,Wood,Hollow Metal,NR,HW-3,1,585
292,Conference 4,36,84,Hollow Metal,Hollow Metal,NR,HW-2,1,525
293,Server Room 3,60,84,Hollow Metal,Hollow Metal,20 MIN,HW-3,2,966
294,Waiting 6,42,84,Wood,Hollow Metal,20 MIN,HW-4,1,810
295,Corridor 8,36,96,Hollow Metal,Hollow Metal,60 MIN,HW-10,1,2265
296,Conference 2,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,780
297,Restroom 6,42,84,Hollow Metal,Hollow Metal,90 MIN,HW-10,1,2300
298,Restroom 1,72,84,Hollow Metal,Hollow Metal,60 MIN,HW-9,2,3427
299,Vestibule 2,72,84,Hollow Metal,Hollow Metal,20 MIN,HW-3,2,966
300,Break Room 3,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-10,1,2325
301,Lab 2,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-6,1,1415
302,Exam Room 4,72,84,Wood,Hollow Metal,NR,HW-1,2,525
303,Electrical 6,42,96,Wood,Hollow Metal,45 MIN,HW-9,1,2065
304,Office 7,36,96,Hollow Metal,Hollow Metal,NR,HW-4,1,775
305,Lobby 5,36,84,Wood,Hollow Metal,NR,HW-1,1,345
306,Storage 9,60,84,Wood,Hollow Metal,NR,HW-4,2,1263
307,Electrical 4,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-11,1,2600
308,Janitor 4,36,84,Wood,Hollow Metal,20 MIN,HW-7,1,1600
309,Electrical 7,36,96,Hollow Metal,Hollow Metal,NR,HW-6,1,1350
310,Stair 9,36,84,Hollow Metal,Hollow Metal,60 MIN,HW-9,1,2005
311,Workroom 7,36,84,Hollow Metal,Hollow Metal,90 MIN,HW-10,1,2240
312,Supply 9,42,84,Hollow Metal,Hollow Metal,60 MIN,HW-9,1,2040
313,Stair 2,42,84,Wood,Hollow Metal,20 MIN,HW-3,1,635
314,Lobby 5,36,84,Hollow Metal,Hollow Metal,NR,HW-5,1,1035
315,Janitor 2,36,84,Hollow Metal,Hollow Metal,45 MIN,HW-9,1,2070
316,Office 5,36,84,Wood,Hollow Metal,NR,HW-4,1,850
317,Records 1,36,84,Wood,Hollow Metal,NR,HW-4,1,755
318,Supply 6,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,775
319,Mechanical 3,36,84,Wood,Hollow Metal,NR,HW-4,1,755
320,Corridor 1,36,84,Wood,Hollow Metal,45 MIN,HW-6,1,1415
321,Mechanical 5,60,84,Hollow Metal,Hollow Metal,45 MIN,HW-6,2,2313
322,Exam Room 6,60,84,Hollow Metal,Hollow Metal,20 MIN,HW-6,2,2263
323,Office 5,42,84,Wood,Hollow Metal,NR,HW-3,1,670
324,Mechanical 9,36,84,Wood,Hollow Metal,45 MIN,HW-7,1,1515
325,Break Room 8,36,84,Wood,Hollow Metal,NR,HW-2,1,465
326,Corridor 7,36,84,Wood,Hollow Metal,20 MIN,HW-6,1,1420
327,Waiting 2,36,84,Wood,Hollow Metal,NR,HW-3,1,590
328,Supply 9,36,96,Hollow Metal,Hollow Metal,45 MIN,HW-7,1,1490
329,Reception 1,60,96,Wood,Hollow Metal,45 MIN,HW-9,2,3447
330,Exam Room 2,36,84,Hollow Metal,Hollow Metal,NR,HW-2,1,515
331,Electrical 2,36,84,Wood,Hollow Metal,20 MIN,HW-4,1,770
332,Lab 2,36,84,Wood,Hollow Metal,20 MIN,HW-6,1,1385
333,Corridor 2,60,84,Hollow Metal,Hollow Metal,20 MIN,HW-3,2,991
334,Workroom 8,36,96,Wood,Hollow Metal,NR,HW-1,1,310
335,Records 5,36,84,Wood,Hollow Metal,20 MIN,HW-6,1,1375
336,Stair 6,36,84,Wood,Hollow Metal,20 MIN,HW-3,1,680
337,Reception 8,36,84,Hollow Metal,Hollow Metal,NR,HW-4,1,775
338,Waiting 1,36,96,Wood,Hollow Metal,20 MIN,HW-4,1,750
339,Mechanical 3,42,96,Wood,Hollow Metal,20 MIN,HW-3,1,585
340,Office 2,42,84,Hollow Metal,Hollow Metal,20 MIN,HW-6,1,1435
```
