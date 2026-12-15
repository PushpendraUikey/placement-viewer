"""Company names: the blog spells the same company many ways; map them to one key."""
import re

# Words that do not distinguish companies
NOISE_RE = re.compile(
    r"\b(private|pvt|limited|ltd|inc|llp|llc|corporation|corp|company|india|"
    r"technologies|technology|technolgies|solutions|the)\b")

# normalised key -> key it should be filed under. Add a line here when the
# Companies page shows one company twice.
ALIASES = {
    "ab inbev": "ab inbev gcc",
    "accelquant": "accelequant",
    "accenture global tech role": "accenture",
    "akassa air": "akasa air",
    "amperehour solar": "amperehour",
    "anarock properties consultant": "anarock properties",
    "applied material": "applied materials",
    "aspectratio": "aspect ratio",
    "auxoai": "auxo ai",
    "auxoai engineering": "auxo ai",
    "bharath electronics": "bharat electronics",
    "black and veatch pvt": "black and veatch",
    "bse": "bombay stock exchange",
    "cactus partner": "cactus partners",
    "cadence": "cadence design systems",
    "centre for development of telematics": "c dot",
    "confluentia advisors and consulting": "confluentia advisors",
    "credence": "credence resource management",
    "de shaw": "d e shaw",
    "deloitte consulting": "deloitte",
    "eazebuzz": "easebuzz",
    "edelweiss": "edelweiss global market",
    "exxonmobil": "exxon mobil",
    "flowserve controls": "flowserve",
    "fn mathworks": "fn mathlogic consulting services",
    "fractal ai": "fractal",
    "future first": "futures first",
    "futuresfirst": "futures first",
    "futures first job code 2": "futures first",
    "honda": "honda r and d",
    "honda r and d test": "honda r and d",
    "hyde": "hyde ai",
    "icici lombard gic": "icici lombard",
    "ideas a sas": "ideas",
    "ivycap ventures": "ivycap",
    "ivycap ventures advisors": "ivycap",
    "iwealth management": "iwealth",
    "jainam broking": "jainam brokings",
    "jm financials": "jm financial",
    "just deliveries": "justdeliveries",
    "kla tencor": "kla",
    "larsen and tubro": "larsen and toubro",
    "niva bupa health insurance": "niva bupa",
    "nk securities research": "nk securities",
    "nm tronics": "nmtronics",
    "nvidia graphics": "nvidia",
    "one97 communications": "paytm",
    "pace": "iitians pace education",  # Day 15 floor plan; "Pace Stock Broking" is written in full
    "peoples interactive": "people interactive",
    "pocket entertainment ventures": "pocket fm",
    "procdna analytics": "procdna",
    "procter and gamble home products": "procter and gamble",
    "procter and gamble home appliances": "procter and gamble",
    "pulz electronic": "pulz electronics",
    "qi cap investments": "qi cap",
    "qktech": "qk tech",
    "reliance": "reliance industries",
    "sedemac": "sedemac mechatronics",
    "sony japan": "sony",
    "sony group": "sony",
    "stallion asset": "stallion",
    "timbletech": "timble",
    "trc": "tower research capital",
    "toloram group": "tolaram group",
    "update on mckinsey ccn": "mckinsey ccn",
    "walmart global tech": "walmart",
    "walmart global tech global services": "walmart",
    "walter p moore engineering": "walter p moore",
    "ycp auctus": "ycp",
    "zanskar llp research": "zanskar research",
}

# Where the blog's own most common spelling is a typo or too cryptic
DISPLAY = {
    "larsen and toubro": "Larsen & Toubro",
    "c dot": "C-DOT",
    "paytm": "Paytm",
    "iqvia": "IQVIA",
    "nvidia": "NVIDIA",
    "bharat electronics": "Bharat Electronics",
    "ola": "OLA",
    "sony": "Sony Japan",
    "procter and gamble": "Procter & Gamble",
    "mckinsey ccn": "McKinsey CCN",
    "honda r and d": "Honda R&D",
    "slice": "slice",
    "walmart": "Walmart Global Tech",
    "mathworks": "MathWorks",
    "strategy": "Strategy&",
    "justdeliveries": "Just Deliveries",
    "akasa air": "Akasa Air",
    "alphastar": "Alphastar Technologies",
    "pulz electronics": "Pulz Electronics",
}

# One heading, two companies
JOINT = {
    "cloudcraftz and avathon": ["cloudcraftz", "avathon"],
    "datoms and mirana innovations": ["datoms", "mirana innovations"],
    "deriv and wipro": ["deriv", "wipro"],
    "tolaram group and metayb": ["tolaram group", "metayb"],
}

# Headings that are about the placement process, not a company
GENERIC_RE = re.compile(
    r"^(\W*$|important|idc\b|day\b|floor plan|updated? floor|reminder$|correction|formal suit|cancellation|institute (placement|prep)|"
    r"placements?\b|preparatory|core talks|mandatory form|mock|query resolution|resume (making|and)|"
    r"assessments$|skynet|fulcrum|knowledge|jafs?\b|student|welcome|incentive|postponement|no mock|update on offline|"
    r"ats resume|urgent|notice|interims?\b|\d(\.\d)? interim)", re.I)


def keys_for(name: str) -> list[str]:
    """Company key(s) for a heading; [] if the heading is not a company."""
    name = re.sub(r"^\s*(reminder|update)\s*:\s*", "", name, flags=re.I).strip()
    if GENERIC_RE.match(name):
        return []
    key = re.sub(r"\[.*?\]|\(.*?\)|\[.*$", " ", name.lower())
    key = key.replace("&", " and ").replace("’", "").replace("'", "")
    key = re.sub(r"[^a-z0-9]+", " ", key)
    key = NOISE_RE.sub(" ", key)
    key = re.sub(r"\s+", " ", key).strip()
    key = re.sub(r"^and\s+|\s+and$", "", key)
    if not key:
        return []
    if key in JOINT:
        return JOINT[key]
    return [ALIASES.get(key, key)]


def display_name(variants: dict[str, int]) -> str:
    """Pick the most used spelling, without legal suffixes or bracketed notes."""
    def tidy(n):
        n = re.sub(r"^\s*(reminder|update on)\s*:?\s*", "", n, flags=re.I)
        n = re.sub(r"\s*[\[(].*$", "", n)
        n = re.sub(r"[\s,]*\b(private|pvt\.?)\s*(limited|ltd\.?)\.?\s*$|[\s,]*\b(limited|ltd\.?|llp|inc\.?)\s*$", "", n, flags=re.I)
        return n.strip(" ,-–") or n
    score: dict[str, int] = {}
    for n, c in variants.items():
        score[tidy(n)] = score.get(tidy(n), 0) + c
    return max(score, key=lambda n: (score[n], n != n.upper(), -len(n)))
