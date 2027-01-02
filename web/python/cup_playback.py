"""Fixture commands shared by the browser's two tournament sessions."""

from abc import ABC, abstractmethod


RECORDING_ACTIONS = ("recording", "replay", "end-replay")
FIXTURE_ACTIONS = RECORDING_ACTIONS + ("watch-next", "finish-watched", "simulate-next", "finish-cup")


def played(cup):
    return sum(len(round_.results) for round_ in cup.rounds)


def _fixture_number(request):
    number = request.get("fixtureNumber")
    if type(number) is not int or number < 1:
        raise ValueError("Choose a valid fixture number.")
    return number


def _recorded_result(cup, number):
    """Fixture numbers continue across groups and knockout rounds."""
    index = number - 1
    for round_ in cup.rounds:
        if index < len(round_.results):
            return round_.results[index]
        index -= len(round_.results)
    raise ValueError("This fixture has not been played.")


class CupPlayback(ABC):
    """Keep the pending result and replay local to one cup session."""

    def __init__(self, label):
        self._label = label
        self.cup_id = 0
        self.cup = None
        self.lineups = None
        self.frozen = None
        self.pending = None
        self.replaying = None

    @abstractmethod
    def _summary(self):
        """Return the standings and locks for this cup's format."""

    def _check_request(self, action, cup_id):
        if type(cup_id) is not int or cup_id != self.cup_id:
            raise ValueError(f"This request belongs to a different {self._label}.")
        if self.pending is not None and action not in ("finish-watched", "lineups"):
            raise ValueError("Finish watching the current match first.")
        if self.replaying is not None and action not in ("end-replay", "lineups"):
            raise ValueError(f"Return to the {self._label} before continuing.")

    def _check_import(self):
        if self.pending is not None or self.replaying is not None:
            raise ValueError(f"Return to the {self._label} before importing a tournament.")

    def _fixture_command(self, action, request):
        number = _fixture_number(request)
        if action in RECORDING_ACTIONS:
            return self._recording_command(action, number)
        if not self.cup.next_fixture or number != played(self.cup) + 1:
            raise ValueError("Only the next scheduled fixture can be played.")
        if action == "watch-next":
            self.pending = self.cup.generate_next_result()
            return {"cupId": self.cup_id, "fixtureNumber": number, "recording": self.pending.to_dict()}
        if action == "finish-watched":
            self._finish_watched()
        else:
            self._simulate(action, request.get("confirmed"))
        if not self.cup.next_fixture:
            self.lineups.unlock()
        return self._summary()

    def _recording_command(self, action, number):
        if action == "end-replay":
            if self.replaying != number:
                raise ValueError("This replay is not active.")
            self.replaying = None
            return {"cupId": self.cup_id}

        result = _recorded_result(self.cup, number)
        if action == "replay":
            self.replaying = number
        return {"cupId": self.cup_id, "fixtureNumber": number, "recording": result.to_dict()}

    def _finish_watched(self):
        if self.pending is None:
            raise ValueError("There is no match awaiting full time.")
        # Only the worker's original result can change the standings.
        self.cup.record_result(self.pending)
        self.pending = None

    def _simulate(self, action, confirmed):
        if action == "simulate-next":
            self.cup.simulate_next()
        elif action == "finish-cup":
            if confirmed is not True:
                raise ValueError("Confirm before simulating the remaining fixtures.")
            self.cup.simulate_remaining()
        else:
            raise ValueError(f"Invalid action for this {self._label} stage.")
