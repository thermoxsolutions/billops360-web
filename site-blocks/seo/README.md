# Website texts for Google

- `products.py` writes `products.json`: product names, page titles, descriptions and the short text beside the price (Odoo template id is the key).
- `cats.json`: the same for shop categories.
- Written to Odoo with `lang: en_IN`, otherwise the public page keeps the old text.

Set directly in Odoo on 28 Dec 2026:

- Website > custom head code: business details for Google (JSON-LD), and a redirect from thermoxsolutions.odoo.com product and page addresses to www.thermoxsolutions.in.
- Views `tx_seo.product` (2718) and `tx_seo.offer` (2719): description, brand, availability, delivery and 7 day return for Google. Delivery is ₹49, free from ₹599. If the delivery charge or return policy changes, change 2719 too. To undo, archive the two views.
- Categories 7 and 8 (Jewellery) moved off the main website; category 10 Paper Rolls added.
- The sitemap is cached by Odoo for some hours; delete the `/sitemap-1-*.xml` attachments to rebuild it at once.
