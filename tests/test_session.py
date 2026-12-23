from types import SimpleNamespace

import pytest

from placement.session import BLOG_URL, LoginRequired, get

HOME = "https://campus.placements.iitb.ac.in:443/"
SSO = "https://sso.iitb.ac.in/login"


def site(*urls):
    """A fake session whose replies end up at these addresses, one per request."""
    replies = iter(urls)
    return SimpleNamespace(get=lambda url, **kw: SimpleNamespace(url=next(replies), status_code=200))


def test_a_silently_renewed_session_is_asked_again():
    assert get(site(HOME, BLOG_URL + "?page=1"), BLOG_URL).url == BLOG_URL + "?page=1"


@pytest.mark.parametrize("urls", [(SSO,), (HOME, HOME)])
def test_an_expired_session_asks_for_login(urls):
    with pytest.raises(LoginRequired):
        get(site(*urls), BLOG_URL)
