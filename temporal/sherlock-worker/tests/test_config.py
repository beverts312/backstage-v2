import pytest

from sherlock_worker.config import read_config
from sherlock_worker.models import username_problem


def test_defaults():
    config = read_config({"SHERLOCK_JOBS": "", "SHERLOCK_FAKE": ""})
    assert config.temporal_address == "localhost:7233"
    assert config.task_queue == "sherlock"
    assert config.jobs == 10
    assert not config.fake


@pytest.mark.parametrize(
    "env",
    [{"SHERLOCK_JOBS": "0"}, {"SHERLOCK_JOBS": "many"}, {"SHERLOCK_FAKE": "yes"}],
)
def test_rejects_wrong_settings(env):
    with pytest.raises(ValueError, match=next(iter(env))):
        read_config(env)


@pytest.mark.parametrize("username", ["jane", "jane.doe-1", "_jane", ".jane", "zoë"])
def test_allows_usernames(username):
    assert username_problem(username) is None


@pytest.mark.parametrize(
    "username",
    ["", "-jane", "--help", "a b", "a/b", "a?b", "{}", "a\n", "..", "a@b", "a" * 65, 1],
)
def test_rejects_what_is_not_a_username(username):
    assert username_problem(username)
