"""Run matches without reading input or writing to the terminal."""

from engine.attacks import boosts_for_attack, get_attack_value, get_defense_value, play_attack
from engine.match_clock import advance_clock, maybe_take_weather_break, try_snitch_catch
from engine.match_state import MatchState
from engine.penalties import PenaltySchedule
from engine.results import MatchResult
from engine.strategic_timeouts import StrategicTimeouts


def get_seeker_skill(team):
    return next(p.skill for p in team.players if p.role == "Seeker")


def simulate_match_detailed(team1, team2, time_limit=None) -> MatchResult:
    """Play one match without terminal output and retain its full event history."""

    state = MatchState(team1, team2)
    team1_sim, team2_sim = state.teams

    # Schedule the first penalty check before the first strategic timeout check.
    penalties = PenaltySchedule()
    timeouts = StrategicTimeouts(time_limit)

    seeker_skills = (get_seeker_skill(team1_sim), get_seeker_skill(team2_sim))
    while advance_clock(state, time_limit):
        if try_snitch_catch(state, seeker_skills):
            break
        maybe_take_weather_break(state, time_limit)

        state.attack_number += 1
        boost_map = boosts_for_attack(state, timeouts.boosts)
        play_attack(state, boost_map)
        timeouts.after_attack(state)
        penalties.after_attack(state, boost_map)

    return state.result()
