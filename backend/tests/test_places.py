import pytest

from app.places import place, places


def fact(value, quote="", by="", where="Unstop listing"):
    return {"value": value, "key": value.lower(), "quote": quote, "by": by, "where": where, "url": ""}


@pytest.mark.parametrize("value,quote,by,name,exact", [
    # A listing's address, as Unstop really writes them.
    ("Dharwad (hybrid)", "IIT Dharwad, Dharwad", "", "IIT Dharwad, Dharwad", True),
    ("Chennai (hybrid)", "Vellore Institute of Technology, Chennai, Chennai", "", "Vellore Institute of Technology, Chennai", True),
    ("Davanagere (in person)", "Admiezo Solutions Pvt Ltd, Davanagere", "", "Admiezo Solutions Pvt Ltd, Davanagere", True),
    ("Noida (in person)", "Noida, Noida", "", "Noida", False),
    ("Kalyani (in person)", "Kalyani, West Bengal, India", "", "Kalyani", False),
    ("Kalyani (in person)", "", "", "Kalyani", False),
    ("Pune (in person)", "Pune, Maharashtra, 411001", "", "Pune", False),
    ("Pune (in person)", "To be announced, Pune", "", "Pune", False),
    ("In person", "", "", "", False),
    # Wording from a page.
    ("Main Auditorium, Dehradun", "Come to the Main Auditorium, Dehradun!", "ai", "Main Auditorium, Dehradun", True),
    ("IIT Bombay (hybrid)", "Finals at IIT Bombay", "ai", "IIT Bombay", True),
    ("Dehradun", "in Dehradun", "ai", "Dehradun", False),
    ("Bengaluru, Karnataka", "", "", "Bengaluru, Karnataka", False),
    ("Venue will be shared later", "", "", "", False),
])
def test_place(value, quote, by, name, exact):
    assert place(fact(value, quote, by)) == {"name": name, "exact": exact, "where": "Unstop listing"}


def test_online_has_no_place():
    assert place(fact("Online")) is None and place(None) is None


def test_another_source_is_shown_only_when_it_adds_something():
    iit, city = place(fact("Dharwad (hybrid)", "IIT Dharwad, Dharwad")), place(fact("Noida (in person)", "Noida, Noida"))
    site = lambda text: place(fact(text, where="parsec.example"))
    assert places(iit, [site("IIT Dharwad")]) == [iit]
    assert places(iit, [site("Dharwad")]) == [iit]
    assert places(iit, [site("KLE Tech Auditorium, Hubballi")]) == [iit, site("KLE Tech Auditorium, Hubballi")]
    assert places(city, [site("Ceptra Labs, Sector 62, Noida")]) == [city, site("Ceptra Labs, Sector 62, Noida")]
    assert places(None, [site("City Hall, Pune")]) == [site("City Hall, Pune")]
    assert places(None, []) == []
    assert places(iit, [site("CC Lab")]) == [iit]
    assert places(iit, [site("KLE Technological University")]) == [iit, site("KLE Technological University")]
