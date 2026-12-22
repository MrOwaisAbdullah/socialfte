from types import SimpleNamespace

from brain.vision import AssetAnalysis, _filename_to_piece, apply_analysis
from engine import ground


def photo(**kw):
    base = dict(id=kw.pop("name"), kind="photo", processed=True, reject_reason=None, has_people=False, has_text=False,
                consent=False, piece=None, description=None, times_used=0, quality_score=80)
    return SimpleNamespace(**(base | kw))


def test_people_need_consent_and_photos_with_lettering_are_left_out():
    assets = [photo(name="people", has_people=True), photo(name="poster", has_text=True)]
    assert ground.pick_photo(assets, "bed") is None
    assets.append(photo(name="agreed", has_people=True, consent=True))
    assert ground.pick_photo(assets, "bed").id == "agreed"


def test_the_description_helps_choose():
    assets = [photo(name="a", description="a red sofa"), photo(name="b", description="an oak wardrobe by a window")]
    assert ground.pick_photo(assets, "choosing an oak wardrobe").id == "b"


def test_what_the_model_saw_is_saved_within_bounds():
    asset = SimpleNamespace()
    apply_analysis(asset, AssetAnalysis(piece="bed", tier="tier2", variant="oak", quality_score=80, lighting_ok=True,
                                        composition_ok=True, description="  A bed. ", focus_x=1.4, focus_y=-1,
                                        has_people=False, has_text=False))
    assert (asset.description, asset.focus_x, asset.focus_y) == ("A bed.", 1.0, 0.0)


def test_file_names_are_read_with_the_packs_words():
    assert _filename_to_piece("pink-velvet-couch.jpg") == "sofa"
    assert _filename_to_piece("IMG_2231.jpg") is None
