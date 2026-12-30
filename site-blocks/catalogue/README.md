# Catalogues

`python3 gen3.py` writes one A4 PDF for each product and one with everything into `out/`; `python3 gen3.py Parking` writes one.
Words, facts and colours are in `gen3.py`; `gen2.py` holds the layout and the pages that did not change. There are no prices in them: the QR code on the last page opens the product, where today's price is.
`kinds.py` builds a demo shop for each kind of work and `s1.mjs` to `s5.mjs` take the pictures of the screens. `photos/` makes the product pictures: `hq.py` enlarges, `matte.py` and `final.py` cut out, `paper.mjs` draws the bill that curls. `scenes/desk.py` renders the shops, the restaurant, the bus stand and the parking behind them. `compose.py` puts both together into the covers.
In Odoo each PDF is a public attachment. The links are in the short description of the products, on the business pages and in the footer.
A changed PDF needs a new attachment and the links pointed to it.
