import hashlib
import json
import re
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

# Deterministic UUID namespaces for PostgreSQL v2 UUID compatibility
NS_SHG = uuid.UUID("7f3b9a10-4c2e-4f1a-9d6b-2a8e5c1f0b31")
NS_CLF = uuid.UUID("9c4d1e20-6a3b-4d5e-8f7a-1b2c3d4e5f60")

# Approximate centroids for all 14 Kamrup blocks (BLOCK_GEOCODED)
BLOCK_COORDS = {
    "sualkuchi": (26.1690, 91.5700),
    "rampur": (26.0750, 91.3850),
    "hajo": (26.2450, 91.5270),
    "chayani barduar": (26.0900, 91.4700),
    "kamalpur": (26.3510, 91.7030),
    "boko": (25.9750, 91.2360),
    "bihdia jajikona": (26.3420, 91.6480),
    "rani": (26.0580, 91.6150),
    "chaygaon": (26.0460, 91.3520),
    "bezera": (26.3320, 91.7620),
    "chamaria": (26.0950, 91.1680),
    "bongaon": (25.9950, 91.3200),
    "goroimari": (26.1050, 91.2250),
    "rangia-part": (26.4430, 91.6160),
    "rangia": (26.4430, 91.6160),
}

CATEGORY_BLOCKS = {
    "GARMENTS": [
        "sualkuchi", "rampur", "chayani barduar", "kamalpur",
        "rani", "chaygaon", "bihdia jajikona", "rangia-part",
    ],
    "FOOD": [
        "rampur", "chamaria", "chaygaon", "boko", "bezera",
        "kamalpur", "bihdia jajikona", "goroimari", "rangia-part", "bongaon",
    ],
    "HANDICRAFTS": [
        "hajo", "boko", "rani", "chayani barduar",
        "bongaon", "bezera", "sualkuchi", "rampur",
    ],
}

SPECIALTY_POOLS = {
    "GARMENTS": [
        ["Handloom Silk Sarees", "Cotton Kurtis", "Assam Mekhela Chador"],
        ["School Uniforms", "Cotton Tailoring", "Bulk Institutional Shirts"],
        ["Organic Cotton Kurtis", "Handwoven Stoles", "Block-Print Apparel"],
        ["Cotton Aprons", "Tote Bags", "Bulk Stitching & Tailoring"],
    ],
    "FOOD": [
        ["Millet Snacks", "Assam Pitha Mix", "Roasted Dry Snacks"],
        ["Traditional Pickles", "Spice Blends", "Dry Chutneys"],
        ["Roasted Millet Laddoo", "Baked Cookies", "Festive Hampers"],
        ["Dehydrated Chips", "Jaggery Snacks", "Vacuum-Packed Khakhra"],
    ],
    "HANDICRAFTS": [
        ["Hajo Brass & Bell Metal", "Heritage Lamps", "Corporate Gifting"],
        ["Bamboo Craft", "Eco Hampers", "Woven Storage Baskets"],
        ["Terracotta Planters", "Fragile Clay Lamps", "Artisan Home Decor"],
        ["Cane Table Runners", "Gift Boxes", "Handcrafted Wall Hangings"],
    ],
}

PRICE_BANDS = {
    "GARMENTS": {"ECONOMY": (145, 210), "STANDARD": (220, 340), "PREMIUM": (380, 620)},
    "FOOD": {"ECONOMY": (75, 115), "STANDARD": (105, 155), "PREMIUM": (165, 240)},
    "HANDICRAFTS": {"ECONOMY": (130, 210), "STANDARD": (220, 360), "PREMIUM": (390, 680)},
}

FORBIDDEN_COL_TERMS = (
    "account", "ifsc", "bank", "branch", "shg category",
    "social", "caste", "phone", "mobile", "aadhaar", "aadhar",
)


def norm_text(val) -> str:
    if pd.isna(val):
        return ""
    return re.sub(r"\s+", " ", str(val).strip())


def stable_unit_float(key: str) -> float:
    digest = hashlib.sha256(key.encode("utf-8")).hexdigest()
    return int(digest[:8], 16) / float(0xFFFFFFFF)


def find_col(columns, keywords):
    norm_map = {c: norm_text(c).lower() for c in columns}
    for kw in keywords:
        for orig, low in norm_map.items():
            if low == kw:
                return orig
    for kw in keywords:
        for orig, low in norm_map.items():
            if kw in low:
                return orig
    return None


def load_sanitized_dataframe(xlsx_path: Path) -> pd.DataFrame:
    xls = pd.ExcelFile(xlsx_path)
    sheet = "Report Data" if "Report Data" in xls.sheet_names else xls.sheet_names[0]
    raw = pd.read_excel(xlsx_path, sheet_name=sheet, header=None, dtype=str)

    # Detect actual header row containing "SHG Code"
    header_idx = 0
    for idx in range(min(15, len(raw))):
        row_vals = [norm_text(v).lower() for v in raw.iloc[idx].tolist()]
        if any("shg code" in v for v in row_vals):
            header_idx = idx
            break

    df = pd.read_excel(xlsx_path, sheet_name=sheet, header=header_idx, dtype=str)

    # Immediately strip all sensitive banking / demographic columns
    drop_cols = [
        c for c in df.columns
        if any(term in norm_text(c).lower() for term in FORBIDDEN_COL_TERMS)
    ]
    df = df.drop(columns=drop_cols, errors="ignore")
    return df


def build_profiles(xlsx_path: Path) -> list[dict]:
    df = load_sanitized_dataframe(xlsx_path)

    c_code = find_col(df.columns, ["shg code"])
    c_name = find_col(df.columns, ["shg name"])
    c_state = find_col(df.columns, ["state"])
    c_dist = find_col(df.columns, ["district"])
    c_block = find_col(df.columns, ["block"])
    c_gp = find_col(df.columns, ["gram panchayat", "gp"])
    c_village = find_col(df.columns, ["village"])
    c_vo = find_col(df.columns, ["primary parent cbo", "vo"])
    c_clf = find_col(df.columns, ["secondary parent cbo", "clf"])
    c_type = find_col(df.columns, ["shg type", "type"])
    c_status = find_col(df.columns, ["status (active/inactive)", "active/inactive", "shg status"])
    c_members = find_col(df.columns, ["active members", "members"])
    c_l1 = find_col(df.columns, ["primary livelihood"])
    c_l2 = find_col(df.columns, ["secondary livelihood"])
    c_l3 = find_col(df.columns, ["tertiary livelihood"])
    c_form = find_col(df.columns, ["formation date", "date of formation"])

    required = [c_code, c_name, c_block, c_village, c_members]
    if any(col is None for col in required):
        raise ValueError(f"Missing expected columns. Found: {list(df.columns)}")

    records = []
    for _, row in df.iterrows():
        code_raw = norm_text(row.get(c_code, ""))
        if not code_raw or not re.search(r"\d", code_raw):
            continue
        code = re.sub(r"\D", "", code_raw).zfill(11)

        status = norm_text(row.get(c_status, "Active")).lower() if c_status else "active"
        if status and "active" not in status:
            continue

        shg_type = norm_text(row.get(c_type, "")) if c_type else ""
        if shg_type and "woman" not in shg_type.lower():
            continue

        vo = norm_text(row.get(c_vo, "")) if c_vo else ""
        clf = norm_text(row.get(c_clf, "")) if c_clf else ""
        if vo in ("", "-") or clf in ("", "-"):
            continue

        try:
            members = int(float(norm_text(row.get(c_members, "0"))))
        except ValueError:
            continue
        if members < 8:
            continue

        livelihoods = " ".join([
            norm_text(row.get(c_l1, "")).lower() if c_l1 else "",
            norm_text(row.get(c_l2, "")).lower() if c_l2 else "",
            norm_text(row.get(c_l3, "")).lower() if c_l3 else "",
        ])

        form_raw = norm_text(row.get(c_form, "")) if c_form else ""
        year_match = re.search(r"(19|20)\d{2}", form_raw)
        formation_year = int(year_match.group(0)) if year_match else None

        records.append({
            "code": code,
            "name": norm_text(row.get(c_name, "")),
            "state": norm_text(row.get(c_state, "Assam")) or "Assam",
            "district": norm_text(row.get(c_dist, "Kamrup")) or "Kamrup",
            "block": norm_text(row.get(c_block, "")),
            "gp": norm_text(row.get(c_gp, "")) if c_gp else "",
            "village": norm_text(row.get(c_village, "")),
            "vo": vo,
            "clf": clf,
            "members": members,
            "livelihoods": livelihoods,
            "formation_year": formation_year,
        })

    # Sort deterministically by official SHG Code
    records.sort(key=lambda r: r["code"])

    selected_by_cat = {"GARMENTS": [], "FOOD": [], "HANDICRAFTS": []}
    used_codes = set()
    used_villages_per_cat = {k: set() for k in selected_by_cat}

    def pick_for_category(cat: str, target_count: int):
        pref_blocks = CATEGORY_BLOCKS[cat]
        # Round-robin across preferred blocks to guarantee wide block spread
        block_buckets = {b: [] for b in pref_blocks}
        fallback = []

        for r in records:
            if r["code"] in used_codes:
                continue
            b_low = r["block"].lower()
            has_mfg = "manufacturing" in r["livelihoods"]
            has_food_cue = any(k in r["livelihoods"] for k in ("agriculture", "horticulture", "ntfp", "food"))

            if cat == "FOOD":
                qualifies = has_mfg and has_food_cue
            else:
                qualifies = has_mfg

            if qualifies and b_low in block_buckets:
                block_buckets[b_low].append(r)
            elif has_mfg or (cat == "FOOD" and has_food_cue):
                fallback.append(r)

        # Pass 1: unique villages across preferred blocks
        progressed = True
        while len(selected_by_cat[cat]) < target_count and progressed:
            progressed = False
            for b in pref_blocks:
                if len(selected_by_cat[cat]) >= target_count:
                    break
                while block_buckets[b]:
                    cand = block_buckets[b].pop(0)
                    v_key = f"{b}|{cand['village'].lower()}"
                    if cand["code"] in used_codes or v_key in used_villages_per_cat[cat]:
                        continue
                    used_codes.add(cand["code"])
                    used_villages_per_cat[cat].add(v_key)
                    selected_by_cat[cat].append(cand)
                    progressed = True
                    break

        # Pass 2: fill any remaining slots from fallback pool
        for cand in fallback:
            if len(selected_by_cat[cat]) >= target_count:
                break
            if cand["code"] in used_codes:
                continue
            used_codes.add(cand["code"])
            selected_by_cat[cat].append(cand)

    pick_for_category("GARMENTS", 20)
    pick_for_category("FOOD", 20)
    pick_for_category("HANDICRAFTS", 20)

    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()
    profiles = []

    for cat in ("GARMENTS", "FOOD", "HANDICRAFTS"):
        for idx, r in enumerate(selected_by_cat[cat]):
            b_low = r["block"].lower()
            base_lat, base_lng = BLOCK_COORDS.get(b_low, (26.1445, 91.5500))
            lat_off = (stable_unit_float(f"lat|{r['block']}|{r['village']}") - 0.5) * 0.09
            lng_off = (stable_unit_float(f"lng|{r['block']}|{r['village']}") - 0.5) * 0.09

            u1 = stable_unit_float(f"cap|{r['code']}")
            u2 = stable_unit_float(f"perf|{r['code']}")
            u3 = stable_unit_float(f"tier|{r['code']}")

            if cat == "GARMENTS":
                per_member = 180 + int(u1 * 80)
            elif cat == "FOOD":
                per_member = 230 + int(u1 * 70)
            else:
                per_member = 105 + int(u1 * 45)

            monthly_cap = int(round((r["members"] * per_member) / 10.0) * 10)
            avail_ratio = 0.62 + (u2 * 0.28)
            avail_cap = int(round((monthly_cap * avail_ratio) / 10.0) * 10)

            # 10 cold-start profiles across the 60 (indices 16, 17, 18 in each cat + 1)
            is_cold_start = (idx in (16, 17, 18)) or (cat == "FOOD" and idx == 15)
            # 2 paused SHGs (1 GARMENTS, 1 HANDICRAFTS) to test INACTIVE filter
            is_active = not (idx == 19 and cat in ("GARMENTS", "HANDICRAFTS"))

            if u3 < 0.35:
                price_tier = "ECONOMY"
            elif u3 < 0.80:
                price_tier = "STANDARD"
            else:
                price_tier = "PREMIUM"

            if is_cold_start:
                completed = 0
                avg_quality = round(84.0 + u2 * 4.5, 2)
                defect_rate = round(1.8 + (1 - u2) * 1.1, 2)
                on_time = round(88.0 + u2 * 4.0, 2)
                certs = ["FSSAI"] if (cat == "FOOD" and idx % 2 == 0) else None
                perf_tag = "COLD_START_BASELINE"
            else:
                completed = 8 + int(u2 * 78)
                avg_quality = round(85.5 + u2 * 12.0, 2)
                defect_rate = round(max(0.4, 2.4 - u2 * 1.9), 2)
                on_time = round(86.0 + u2 * 12.5, 2)
                if cat == "FOOD":
                    if idx < 11:
                        certs = ["FSSAI", "ISO-22000"] if idx % 3 == 0 else ["FSSAI"]
                    else:
                        certs = None
                elif cat == "GARMENTS":
                    if idx < 8:
                        certs = ["Handloom Mark", "GOTS Organic"] if idx % 2 == 0 else ["Handloom Mark"]
                    else:
                        certs = None
                else:
                    if idx < 8:
                        certs = ["Craftmark", "GI Tag"] if idx % 2 == 0 else ["Craftmark"]
                    else:
                        certs = None
                perf_tag = "PILOT_ESTIMATED"

            band_min, band_max = PRICE_BANDS[cat][price_tier]
            specialties = SPECIALTY_POOLS[cat][idx % len(SPECIALTY_POOLS[cat])]

            profiles.append({
                # Schema v2 Table 2 (shg_matching_profiles) columns
                "shg_id": str(uuid.uuid5(NS_SHG, r["code"])),
                "primary_category": cat,
                "specialties": specialties,
                "base_geo": {
                    "lat": round(base_lat + lat_off, 5),
                    "lng": round(base_lng + lng_off, 5),
                },
                "district": r["district"].title(),
                "state": r["state"].title(),
                "cluster_federation_id": str(uuid.uuid5(NS_CLF, r["clf"].lower())),
                "price_tier": price_tier,
                "avg_quality_score": avg_quality,
                "defect_rate_pct": defect_rate,
                "on_time_delivery_pct": on_time,
                "completed_orders_count": completed,
                "monthly_unit_capacity": monthly_cap,
                "current_available_capacity": avail_cap,
                "certifications": certs,
                "is_active": is_active,
                "updated_at": now_iso,
                # Verified display & provenance metadata (non-PII)
                "shg_name": r["name"].title(),
                "nrlm_shg_code": r["code"],
                "block": r["block"].title(),
                "gram_panchayat": r["gp"].title(),
                "village": r["village"].title(),
                "vo_name": r["vo"].title(),
                "cluster_federation_name": r["clf"].title(),
                "active_members": r["members"],
                "formation_year": r["formation_year"],
                "estimated_unit_price_band": {"min": band_min, "max": band_max},
                "is_cold_start_profile": is_cold_start,
                "data_provenance": {
                    "identity_and_federation": "NRLM_VERIFIED",
                    "location_coordinates": "BLOCK_GEOCODED",
                    "capacity": "DERIVED_FROM_MEMBERS",
                    "category_and_specialties": "INFERRED_FROM_BLOCK_LIVELIHOOD",
                    "performance_metrics": perf_tag,
                },
            })

    # Hard privacy assertion before writing output
    for p in profiles:
        for k in p.keys():
            kl = k.lower()
            assert not any(bad in kl for bad in ("account", "ifsc", "bank", "branch", "phone", "mobile", "aadhaar")), (
                f"Privacy guard failed: forbidden key '{k}' detected!"
            )

    return profiles


def main():
    xlsx_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("data/D02 - SHG Details Report - KAMRUP - AS.xlsx")
    if not xlsx_path.exists():
        raise FileNotFoundError(f"Excel file not found: {xlsx_path.resolve()}")

    profiles = build_profiles(xlsx_path)

    out_js = Path("src/data/kamrupShgProfiles.js")
    out_js.parent.mkdir(parents=True, exist_ok=True)
    header = (
        "// Auto-generated from DAY-NRLM MIS (D02 - SHG Details Report - KAMRUP - AS.xlsx)\n"
        "// Sanitized: all banking & demographic columns stripped. Zero member PII.\n\n"
    )
    out_js.write_text(
        header + "export const KAMRUP_SHG_PROFILES = " + json.dumps(profiles, indent=2) + ";\n",
        encoding="utf-8",
    )

    out_json = Path("data/kamrup_shg_profiles_60.json")
    out_json.parent.mkdir(parents=True, exist_ok=True)
    out_json.write_text(json.dumps(profiles, indent=2), encoding="utf-8")

    blocks = sorted({p["block"] for p in profiles})
    null_certs = sum(1 for p in profiles if p["certifications"] is None)
    cold_starts = sum(1 for p in profiles if p["is_cold_start_profile"])
    paused = sum(1 for p in profiles if not p["is_active"])
    print(f"Generated {len(profiles)} sanitized SHG profiles -> {out_js}")
    print(f"Blocks covered: {len(blocks)} | Cold-start: {cold_starts} | Null certs: {null_certs} | Paused: {paused}")


if __name__ == "__main__":
    main()
