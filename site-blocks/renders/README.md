# The scenes on the business pages

Each script draws one scene with Blender (`pip install bpy`), on the processor: `python3 rest.py f` (f is full size, q is a quick look).
`rest.py`, `school.py`, `bus.py` and `hotel.py` draw the same scene more than once with one thing changed; the page shows the change through a soft window.
`labels.py` draws the product labels first, with their barcodes. The brand names on them are invented.
`paper.py` draws the curled bill paper and its shadow; `../real.py` packs them into `real.js`.

After a render: `python3 real_scenes.py`, `python3 real.py`, `python3 business_pages.py`, `python3 home_page.py`. Then make new attachments in Odoo
(real.js, pages.js, pages.css, home.js, home.css and the pictures in `img/real`) and point the pages to them, in en_US and en_IN.
