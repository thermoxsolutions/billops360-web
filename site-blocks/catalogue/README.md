# Catalogues

`python3 gen.py` writes one A4 PDF for each product and one with everything into `out/`; `python3 gen.py Parking` writes one.
Words, facts and colours are in `gen.py`. There are no prices in them: the QR code on the last page opens the product, where today's price is.
`kinds.py` builds a demo shop for each kind of work and `s1.mjs` to `s5.mjs` take the pictures of the screens. `cut.py` cuts the products out of their photos.
In Odoo each PDF is a public attachment. The links are in the short description of the products, on the business pages and in the footer.
A changed PDF needs a new attachment and the links pointed to it.
