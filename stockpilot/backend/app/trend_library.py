"""Trends library: researched product trends per niche, available to everyone without AI.

Built from public trend trackers and seller reports (sources linked on every item).
Third-party sales trackers estimate; they are not official platform numbers, so the
app shows these as signals to check, not guarantees. Pro's live Trend Scout searches
the web again for the seller's exact niche.
"""

RESEARCHED_ON = "2026-10-27"

LIBRARY: list[dict] = [
    {
        "key": "pets",
        "name": "Pet supplies",
        "keywords": ["pet", "dog", "cat", "puppy", "kitten", "aquarium", "bird"],
        "summary": "Pet supplies are one of TikTok Shop's fastest-growing categories. Health and treats lead sales, and smart feeders and fountains are the gadget angle.",
        "items": [
            {"name": "Pet probiotics and dental chews", "why": "Health products top the TikTok Shop pet rankings by sales score.",
             "signal": "AfterShip's US TikTok Shop pet list ranks weight control, probiotics, collar charms, dog toys and dental chews at the top.",
             "momentum": "rising", "competition": "high", "supplier_search": "dog probiotic chews private label",
             "source": "https://ecommerce.aftership.com/product-trend-list/best-animals-pet-supplies-product-to-sell-tiktok-shop-us"},
            {"name": "Kennel and litter odour eliminator", "why": "A cleaning product topped a recent US TikTok Shop pet chart.",
             "signal": "FindNiche (1 Sep 2026): a kennel odour concentrate at $24.95 led US pet sales with about 2.9K orders in 7 days.",
             "momentum": "rising", "competition": "medium", "price_hint": "around $25", "supplier_search": "pet odor eliminator concentrate enzyme",
             "source": "https://findniche.com/zh/tiktok/trending-pet-supplies-products-us"},
            {"name": "Collar charms and personalised tags", "why": "Cheap, giftable and very visual on video.",
             "signal": "Collar charms rank among the top pet product types on AfterShip's TikTok Shop list.",
             "momentum": "rising", "competition": "medium", "supplier_search": "dog collar charm personalized tag",
             "source": "https://ecommerce.aftership.com/product-trend-list/best-animals-pet-supplies-product-to-sell-tiktok-shop-us"},
            {"name": "Build-your-own natural treat bundles", "why": "Bundles lift order value and suit subscription offers.",
             "signal": "FindNiche UK: a natural dog treat bundle at £7.13 had about 2.3K orders in 7 days.",
             "momentum": "rising", "competition": "medium", "price_hint": "around £7", "supplier_search": "natural dog treats bundle",
             "source": "https://findniche.com/tiktok/trending-pet-supplies-products-gb"},
            {"name": "Smart feeders and water fountains", "why": "Owners want to look after pets remotely; good margins on gadgets.",
             "signal": "Named as 2026 opportunities alongside GPS collars and automated toys (GemPages trend guide).",
             "momentum": "steady", "competition": "high", "supplier_search": "wifi pet feeder camera",
             "source": "https://gempages.net/blogs/shopify/trending-shopify-product-ideas"},
        ],
    },
    {
        "key": "kitchen",
        "name": "Kitchen & household",
        "keywords": ["kitchen", "cook", "food", "household", "cleaning", "home goods", "baking"],
        "summary": "Practical, demo-friendly items win: storage sets, cleaning tools and compact appliances that look good in a 15-second video.",
        "items": [
            {"name": "Airtight food storage container sets", "why": "Organisation content is huge, and sets raise order value.",
             "signal": "FindNiche US kitchenware (Jun 2026): a 40-piece airtight set at $19.98 led with about 1.8K orders in 7 days.",
             "momentum": "steady", "competition": "high", "price_hint": "around $20", "supplier_search": "40 piece airtight food storage containers",
             "source": "https://findniche.com/tiktok/trending-kitchenware-products-us"},
            {"name": "Non-scratch wire dishwashing cloths", "why": "Cheap, repeat purchase, easy to show working.",
             "signal": "Named as a high-volume TikTok Shop seller in Mega Digital's 2026 roundup.",
             "momentum": "rising", "competition": "medium", "supplier_search": "non scratch wire dishwashing rag",
             "source": "https://megadigital.ai/en/blog/top-selling-items-on-tiktok-shop/"},
            {"name": "Mini waffle and egg sandwich makers", "why": "Compact, giftable, very visual.",
             "signal": "Listed among high-volume TikTok Shop kitchen sellers in 2026 (Mega Digital).",
             "momentum": "steady", "competition": "medium", "supplier_search": "mini waffle maker egg sandwich maker",
             "source": "https://megadigital.ai/en/blog/top-selling-items-on-tiktok-shop/"},
            {"name": "Smart soap and kitchen dispensers", "why": "Strong TikTok momentum for touch-free dispensers.",
             "signal": "An Accio market report links very high TikTok momentum to smart dispensers (single-model sales estimates are unverified).",
             "momentum": "rising", "competition": "medium", "supplier_search": "automatic soap dispenser kitchen",
             "source": "https://www.accio.com/business/cuoch"},
        ],
    },
    {
        "key": "beauty",
        "name": "Beauty & skincare",
        "keywords": ["beauty", "skin", "skincare", "makeup", "cosmetic", "hair", "nail", "face"],
        "summary": "Collagen masks and K-beauty lead TikTok Shop sales. Supplements now outsell facial skincare there, and raw demo videos beat polished ads.",
        "items": [
            {"name": "Collagen overnight masks (K-beauty style)", "why": "The category's top sellers are collagen products.",
             "signal": "FastMoss Q2 2026: medicube's PDRN Pink Collagen balm was TikTok Shop US's #1 product ($16.99M). Medicube's collagen night mask stayed in the Top 10 for months.",
             "momentum": "exploding", "competition": "high", "supplier_search": "collagen overnight wrapping mask OEM",
             "source": "https://www.fastmoss.com/blog/best-selling-tiktok-shop-products-us-q2-2026/"},
            {"name": "Beauty supplements (magnesium, collagen)", "why": "Supplements became TikTok Shop's largest Health & Beauty category.",
             "signal": "FastMoss Q2 2026: Toplux Magnesium was #2 ($14.23M); supplements outpace facial skincare.",
             "momentum": "exploding", "competition": "high", "supplier_search": "magnesium gummies private label",
             "source": "https://www.fastmoss.com/blog/best-selling-tiktok-shop-products-us-q2-2026/"},
            {"name": "LED light therapy masks", "why": "Tech beauty devices with a high price point and strong before/after content.",
             "signal": "Listed in 2026 TikTok trend roundups as a leading beauty device.",
             "momentum": "rising", "competition": "medium", "supplier_search": "LED face mask 7 colors",
             "source": "https://www.hypersku.com/v2/blog/tiktok-trending-products-2026/"},
            {"name": "Ice rollers and gua sha tools", "why": "Low cost, easy demos, good bundle add-ons.",
             "signal": "Beauty tools are named alongside serums and masks as drivers of impressions and conversion (Trendtrack).",
             "momentum": "steady", "competition": "high", "supplier_search": "ice roller face gua sha set",
             "source": "https://www.trendtrack.io/blog-post/top-8-best-dropshipping-products-on-tiktok-shop"},
        ],
    },
    {
        "key": "fitness",
        "name": "Home fitness",
        "keywords": ["fitness", "gym", "workout", "yoga", "exercise", "sport", "pilates", "running"],
        "summary": "Cheap, compact gear keeps winning across Amazon and TikTok. Peak season is January to March (New Year resolutions), so stock up from December.",
        "items": [
            {"name": "Weighted vests", "why": "Appears in Amazon home-gym best-seller reports.",
             "signal": "AsInsight's July 2026 home gym report lists a weighted vest among top sellers.",
             "momentum": "rising", "competition": "medium", "supplier_search": "adjustable weighted vest women",
             "source": "https://www.asinsight.com/report/US/home-gym-equipment"},
            {"name": "Resistance band sets", "why": "Under $50, versatile, easy to store.",
             "signal": "WisePPC's 2026 Amazon fitness list is led by resistance bands, adjustable dumbbells, yoga mats and foam rollers.",
             "momentum": "steady", "competition": "high", "supplier_search": "resistance bands set handles door anchor",
             "source": "https://wiseppc.com/blog/amazon-best-selling-fitness-products/"},
            {"name": "Foldable yoga mats and magnetic gym accessories", "why": "Named TikTok Shop categories for 2026.",
             "signal": "Dropified's 2026 TikTok Shop fitness guide names foldable yoga mats and magnetic gym accessories (vendor guide).",
             "momentum": "rising", "competition": "medium", "supplier_search": "foldable yoga mat travel",
             "source": "https://www.dropified.com/blog/the-complete-2026-guide-to-selling-fitness-workout-products-on-tiktok-shop-from-activewear-to-supplements/"},
            {"name": "Jump ropes (weighted / smart)", "why": "Low price, high repeat content.",
             "signal": "A jump rope appears among top sellers in AsInsight's July 2026 home gym report.",
             "momentum": "steady", "competition": "high", "supplier_search": "weighted jump rope ball bearing",
             "source": "https://www.asinsight.com/report/US/home-gym-equipment"},
        ],
    },
    {
        "key": "tech",
        "name": "Tech gadgets & gaming",
        "keywords": ["tech", "gadget", "gaming", "game", "phone", "electronic", "computer", "retro", "audio"],
        "summary": "Tech accessories are a standing winner, but specific beats generic: an item aimed at one type of buyer outsells a broad version. $15–50 converts best on TikTok.",
        "items": [
            {"name": "Niche phone mounts (e.g. for rideshare drivers)", "why": "A defined buyer with a specific need.",
             "signal": "Dropified's 2026 guide uses the rideshare dashboard mount as the model winning product.",
             "momentum": "steady", "competition": "medium", "supplier_search": "dashboard phone mount magnetic rideshare",
             "source": "https://www.dropified.com/blog/the-complete-guide-to-finding-winning-dropshipping-products-in-2026/"},
            {"name": "Portable power banks and neck fans", "why": "Remote work and travel keep demand steady.",
             "signal": "Carro's 2026 expert picks name power banks, wireless earbuds, smart lighting and neck fans.",
             "momentum": "steady", "competition": "high", "supplier_search": "magnetic power bank 10000mah",
             "source": "https://getcarro.com/blog/trending-products-for-dropshipping"},
            {"name": "Mini projectors", "why": "Visual product with a strong 'wow' demo.",
             "signal": "Listed among trending portable tech in 2026 dropshipping roundups.",
             "momentum": "rising", "competition": "medium", "supplier_search": "mini projector 1080p portable",
             "source": "https://megadigital.ai/en/blog/best-winning-products/"},
            {"name": "Cases and accessories for new consoles", "why": "Everyone who got a console for the holidays now needs a case, grips and a charger.",
             "signal": "Holiday 2026 forecasts named Nintendo Switch 2, PlayStation 5/Pro and Xbox Series X as top sellers.",
             "momentum": "rising", "competition": "high", "supplier_search": "switch 2 carrying case accessories",
             "source": "https://appleworld.today/2026/09/iphone-duo-iphone-18-pro-and-airpods-pro-3-are-predicted-to-be-among-the-top-selling-products-over-the-holiday-season/"},
        ],
    },
    {
        "key": "jewelry",
        "name": "Jewelry & accessories",
        "keywords": ["jewel", "necklace", "ring", "earring", "bracelet", "fashion", "accessor", "watch", "bag", "hat"],
        "summary": "Personalised and minimalist pieces lead on Etsy. Celestial designs and sculptural 'wearable art' are growing.",
        "items": [
            {"name": "Personalised name and birthstone necklaces", "why": "Gift-driven, meaningful, high perceived value.",
             "signal": "Outfy's 2026 Etsy guide puts personalised jewellery among Etsy's best-selling items.",
             "momentum": "steady", "competition": "high", "supplier_search": "custom name necklace stainless steel",
             "source": "https://www.outfy.com/blog/top-selling-handmade-jewelry-on-etsy/"},
            {"name": "Dainty stacking rings", "why": "Minimalist trend; customers buy several.",
             "signal": "Stacking rings and dainty initial necklaces are named as rising on Etsy in 2026.",
             "momentum": "rising", "competition": "medium", "supplier_search": "dainty stacking ring set gold plated",
             "source": "https://www.outfy.com/blog/top-selling-handmade-jewelry-on-etsy/"},
            {"name": "Celestial (moon & star) jewellery", "why": "Fits boho and spiritual aesthetics; strong on TikTok.",
             "signal": "Sell The Trend lists celestial jewellery for TikTok launches, with low reported saturation (11%).",
             "momentum": "rising", "competition": "low", "supplier_search": "moon star necklace moonstone",
             "source": "https://www.sellthetrend.com/niche/jewelry-and-watches"},
            {"name": "Chunky sculptural rings and cuffs", "why": "Jewellery moving toward 'wearable art'.",
             "signal": "Outfy's 2026 trends describe chunky rings, curved cuffs and textured finishes.",
             "momentum": "rising", "competition": "low", "supplier_search": "chunky sculptural ring gold",
             "source": "https://www.outfy.com/blog/top-selling-handmade-jewelry-on-etsy/"},
        ],
    },
    {
        "key": "home_decor",
        "name": "Home decor",
        "keywords": ["decor", "interior", "home", "candle", "lighting", "furniture", "living"],
        "summary": "A shift from minimalism to warm, layered, personal spaces: textured textiles, earthy neutrals and sculptural pieces. Tumblers and candles top TikTok Home lists.",
        "items": [
            {"name": "Tumblers and thermoses", "why": "Top of TikTok Shop's US Home & Garden best-seller and growth lists.",
             "signal": "AfterShip 2026: tumblers lead both best-seller and fastest-growing Home & Garden lists.",
             "momentum": "rising", "competition": "high", "supplier_search": "40oz tumbler handle straw",
             "source": "https://ecommerce.aftership.com/product-trend-list/fastest-growing-home-garden-product-tiktok-shop-us"},
            {"name": "Fragrance oils and candles", "why": "Cosy, giftable, repeat purchase.",
             "signal": "Fragrance oil and candles appear on AfterShip's TikTok Shop Home & Garden best-seller list.",
             "momentum": "steady", "competition": "high", "supplier_search": "fragrance oil diffuser set",
             "source": "https://ecommerce.aftership.com/product-trend-list/best-home-garden-product-to-sell-tiktok-shop-us"},
            {"name": "Textured throw pillows and rugs in earthy neutrals", "why": "Warm, layered interiors are the 2026 direction.",
             "signal": "Accio and Gifts & Decor trend reports point to textured textiles and earthy neutral accents.",
             "momentum": "rising", "competition": "medium", "supplier_search": "boucle throw pillow cover neutral",
             "source": "https://www.giftsanddec.com/category/product-trends"},
            {"name": "Decorative jars and storage pouches", "why": "Fast-growing on TikTok Shop Home.",
             "signal": "Decorative jars and storage pouches appear in AfterShip's fastest-growing Home & Garden ranking.",
             "momentum": "rising", "competition": "low", "supplier_search": "decorative glass jar with lid",
             "source": "https://ecommerce.aftership.com/product-trend-list/fastest-growing-home-garden-product-tiktok-shop-us"},
        ],
    },
    {
        "key": "baby",
        "name": "Baby & kids",
        "keywords": ["baby", "kid", "child", "toddler", "toy", "mum", "mom", "parent", "nursery"],
        "summary": "A large, steady market where trust and safety come first. Small accessories sell in volume, and toys peak at the holidays.",
        "items": [
            {"name": "Kids' hair clip and bow sets", "why": "Cheap multi-packs that sell in volume.",
             "signal": "FindNiche's AliExpress Mother & Kids ranking is topped by a 10-piece kids' bow hair clip set.",
             "momentum": "steady", "competition": "high", "supplier_search": "baby girl hair clips bows set",
             "source": "https://findniche.com/aliexpress/best-selling-mother-and-kids-products"},
            {"name": "Eco-friendly / plant-based diapers and wipes", "why": "Parents pay more for eco and skin-safe options.",
             "signal": "LitCommerce lists plant-based, eco-friendly diapers among top baby dropshipping items.",
             "momentum": "steady", "competition": "medium", "supplier_search": "bamboo diapers eco",
             "source": "https://litcommerce.com/blog/best-selling-dropshipping-products/"},
            {"name": "Holiday toys and plush", "why": "Toys get their best deals and biggest demand around Black Friday.",
             "signal": "Holiday 2026 coverage names LEGO Pokémon sets, Jellycat plush and Toy Story 5 merchandise as likely top sellers.",
             "momentum": "rising", "competition": "high", "supplier_search": "plush toy soft animal gift", "until": "2026-12-26",
             "source": "https://appleworld.today/2026/09/iphone-duo-iphone-18-pro-and-airpods-pro-3-are-predicted-to-be-among-the-top-selling-products-over-the-holiday-season/"},
        ],
    },
    {
        "key": "car_outdoor",
        "name": "Car & outdoor",
        "keywords": ["car", "auto", "vehicle", "camp", "outdoor", "hiking", "travel", "van"],
        "summary": "Car camping keeps growing: portable power, lighting and simple, app-free gear. Dashboard accessories have seen strong growth.",
        "items": [
            {"name": "Portable power stations and foldable solar panels", "why": "Sustainability and van life drive demand.",
             "signal": "Global Sources (Jan 2026) lists solar systems and portable power stations among the top camper van accessories.",
             "momentum": "rising", "competition": "high", "supplier_search": "portable power station 300W solar panel",
             "source": "https://www.globalsources.com/knowledge/popular-camper-van-accessories-trending-with-consumers-today/"},
            {"name": "Camping fan with LED lantern", "why": "Cheap, useful, an easy add-on.",
             "signal": "Featured in Amazon car-camping deal roundups at around $26.",
             "momentum": "steady", "competition": "medium", "price_hint": "around $26", "supplier_search": "camping fan LED lantern rechargeable",
             "source": "https://www.thedrive.com/deals/amazons-car-camping-gear-sales-will-make-you-dream-of-exploration"},
            {"name": "Dashboard and car interior accessories", "why": "Strong growth in dashboard accessories.",
             "signal": "An Accio report cites a 140% annual sales increase for dashboard accessories (figure not independently verified).",
             "momentum": "rising", "competition": "medium", "supplier_search": "car dashboard organizer phone holder",
             "source": "https://www.accio.com/business/trending-car-camping-2025"},
        ],
    },
]

# The next big selling season. The app hides it after "until".
_NRF = "https://nrf.com/media-center/press-releases/valentine-s-day-spending-expected-to-reach-new-records"
HOLIDAY = {
    "name": "Valentine's Day",
    "until": "2027-02-14",
    "summary": "Small gifts sell fast in early February. Order by early January if your supplier ships from abroad.",
    "points": [
        {"text": "US shoppers were expected to spend a record $29.1 billion on Valentine's Day 2026, about $200 each (NRF survey).", "source": _NRF},
        {"text": "Pets are a gift list of their own: a record 35% planned to buy one for their pet, $2.1 billion in all.", "source": _NRF},
        {"text": "Candy is the most common gift: 56% of shoppers planned to buy some.", "source": _NRF},
    ],
}


def match_niche(text: str) -> str | None:
    t = (text or "").lower()
    best, score = None, 0
    for n in LIBRARY:
        s = sum(1 for k in n["keywords"] if k in t)
        if s > score:
            best, score = n["key"], s
    return best


def library_payload(niche_text: str = "") -> dict:
    return {"researched_on": RESEARCHED_ON, "niches": LIBRARY, "holiday": HOLIDAY, "match": match_niche(niche_text)}
