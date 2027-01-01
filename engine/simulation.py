"""Run matches without reading input or writing to the terminal."""

import random

from engine.attacks import boosts_for_attack, get_attack_value, get_defense_value, play_attack
from engine.match_clock import advance_clock, maybe_take_weather_break, try_snitch_catch
from engine.match_state import MatchState
from engine.results import MatchResult
from engine.strategic_timeouts import StrategicTimeouts


def get_seeker_skill(team):
    return next(p.skill for p in team.players if p.role == "Seeker")


def simulate_match_detailed(team1, team2, time_limit=None) -> MatchResult:
    """Play one match without terminal output and retain its full event history."""

    state = MatchState(team1, team2)
    team1_sim, team2_sim = state.teams

    # Schedule the first penalty check before the first strategic timeout check.
    next_penalty_attack = random.randint(1, 10)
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

        # --- Penalty kick logic ---
        if state.attack_number == next_penalty_attack:
            if random.random() < 0.20:  # 20% chance for a penalty event
                # Determine which team gets the penalty
                biased_team = state.favored_team
                if biased_team is not None:
                    other_team = team2_sim if biased_team == team1_sim else team1_sim
                    if random.random() < 0.75:
                        penalty_team, defending_team = biased_team, other_team
                    else:
                        penalty_team, defending_team = other_team, biased_team
                else:
                    if random.random() < 0.5:
                        penalty_team, defending_team = team1_sim, team2_sim
                    else:
                        penalty_team, defending_team = team2_sim, team1_sim

                # Find best chaser and opposing keeper (using current skills + boosts)
                shooting_chasers = [p for p in penalty_team.players if p.role == "Chaser"]
                if shooting_chasers:
                    chaser = max(shooting_chasers, key=lambda p: p.skill + boost_map[penalty_team])
                    keeper = next(p for p in defending_team.players if p.role == "Keeper")
                    chaser_skill = min(10, chaser.skill + boost_map[penalty_team])
                    keeper_skill = min(10, keeper.skill + boost_map[defending_team])
                    total = chaser_skill + keeper_skill
                    roll = random.randint(1, int(total))
                    state.record_penalty(penalty_team, chaser, keeper, scored=roll <= chaser_skill)
                else:
                    raise ValueError("No chasers?!")

            # Schedule next penalty check
            next_penalty_attack += random.randint(1, 10)

    return state.result()
