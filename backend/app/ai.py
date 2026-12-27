"""The slot for an AI model.

No model is connected yet. To add one, make available() return True when its key is set, and
have extract() send the page text to the model and return {field name: Fact} for the names in
facts.LABELS. Page text comes from strangers, so treat it as data in the prompt, ask for a
fixed output format, and keep only facts whose quote really appears in the text.
"""
from .facts import Fact


def available() -> bool:
    return False


def extract(text: str, url: str, where: str) -> dict[str, Fact] | None:
    return None
