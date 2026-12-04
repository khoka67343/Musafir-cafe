# Image sources and licence — MUsafir CAfe

All food and interior photographs on the site are **real photographs** (none are AI-generated),
served from Unsplash's image CDN and used under the **Unsplash License**:
https://unsplash.com/license — free for commercial and non-commercial use, no permission or
attribution required (attribution is appreciated). Unsplash+ (paid) photos are not used.

Photos are requested resized and auto-formatted (WebP/AVIF where supported), e.g.
`https://images.unsplash.com/photo-<id>?auto=format&fit=crop&w=200&h=200&q=70`.
To look up a photo's page and photographer, search the id on unsplash.com or open the URL above
without parameters.

These are stand-ins until MUsafir CAfe has its own photography. Replace the ids in the data files.

## Digital menu book (`src/data/menuBook.js`)

Every item uses a different photo (31 unique images including the welcome page).

| Item | Unsplash photo id |
| --- | --- |
| Welcome page — dining room | 1517248135467-4c7edcad34c4 |
| Margherita | 1574071318508-1cdbab80d002 |
| Classic Pepperoni | 1628840042765-356cda07504e |
| Garden Green | 1593560708920-61dd98c46a4e |
| BBQ Chicken | 1571407970349-bc81e7e96d47 |
| Musafir Special | 1595708684082-a173bb3a06c5 |
| Four Cheese Pull | 1588315029754-2dd089d39a1a |
| Classic Cheeseburger | 1568901346375-23c9450c58cd |
| Smoky Stack | 1553979459-d2229ba7433b |
| Garden Burger | 1571091718767-18b5b1457add |
| Double Cheese Melt | 1572802419224-296b0aeee0d9 |
| Street Smash | 1607013251379-e6eecfffe234 |
| Burger & Fries | 1551782450-a2132b4ba21d |
| Penne Arrabbiata | 1621996346565-e3dbc646d9a9 |
| Fettuccine Alfredo | 1645112411341-6c4fd023714a |
| Garlic Prawn Pasta | 1563379926898-05f4575a45d8 |
| Penne Rosa | 1555949258-eb67b1ef0ceb |
| Musafir Ramen | 1569718212165-3a8278d5f624 |
| Street Chow Mein | 1585032226651-759b368d7246 |
| Crispy Fried Chicken | 1626082927389-6cd097cdc6ec |
| Hot Wings | 1608039755401-742074f0548d |
| Herb Grilled Chicken | 1532550907401-a500c9a57435 |
| Roast Half Chicken | 1598103442097-8b74394b95c6 |
| Basket of Fries | 1630384060421-cb20d0e0649d |
| Onion Rings | 1639024471283-03518883512d |
| Iced Caramel Coffee | 1461023058943-07fcbe16d735 |
| Strawberry Lemonade | 1497534446932-c925b458314e |
| Cookies & Cream Shake | 1572490122747-3968b75cc699 |
| Chocolate Fudge Cake | 1578985545062-69928b1d9587 |
| Warm Brownie | 1606313564200-e75d5e30476c |
| Cookie Crumble Jar | 1563805042-7684c019e1cb |

## Homepage (`src/data/images.js`, `src/data/menu.js`, `src/components/Gallery.jsx`)

Intro pizza 1628840042765-356cda07504e · Hero 1585238342024-78d387f4a707 ·
Story 1414235077428-338989a2e8c0 and 1509042239860-f550ce710b93 ·
Gallery 1600565193348-f74bd3c7ccdf, 1517248135467-4c7edcad34c4, 1541745537411-b8046dc6d66c,
1571877227200-a0d98ea607e9, 1554118811-1e0d58224f24 · Menu preview 1574071318508-1cdbab80d002,
1534308983496-4fabb1a015ee, 1593560708920-61dd98c46a4e, 1600891964092-4316c288032e,
1540189549336-e6e99c3679fe, 1442512595331-e89e73853f31.

## Code

`src/vendor/page-flip/` — StPageFlip 2.0.7 © 2020 Nodlik, MIT License (copy in that folder),
vendored with one documented patch (render loop stops on `destroy()`).
