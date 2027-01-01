"""Run matches without reading input or writing to the terminal."""

import random

from engine.attacks import boosts_for_attack, get_attack_value, get_defense_value, play_attack
from engine.match_clock import advance_clock, maybe_take_weather_break, try_snitch_catch
from engine.match_state import MatchState
from engine.results import MatchResult


def get_seeker_skill(team):
    return next(p.skill for p in team.players if p.role == "Seeker")


def simulate_match_detailed(team1, team2, time_limit=None) -> MatchResult:
    """Play one match without terminal output and retain its full event history."""

    state = MatchState(team1, team2)
    team1_sim, team2_sim = state.teams

    # Schedule the first penalty check before the first strategic timeout check.
    next_penalty_attack = random.randint(1, 10)
    next_strategic_timeout_attack = random.randint(10, 20)
    timeout_count = 0
    active_boosts = []

    seeker_skills = (get_seeker_skill(team1_sim), get_seeker_skill(team2_sim))
    while advance_clock(state, time_limit):
        if try_snitch_catch(state, seeker_skills):
            break
        maybe_take_weather_break(state, time_limit)

        state.attack_number += 1
        boost_map = boosts_for_attack(state, active_boosts)
        play_attack(state, boost_map)

        # Check for strategic timeout
        if not time_limit and state.attack_number == next_strategic_timeout_attack:
            if random.random() < 0.20:  # 20% chance
                timeout_count += 1
                # Who calls it?
                team1_score, team2_score = state.score
                if team1_score == team2_score:  # tie
                    calling_team, other_team = random.choice([(team1_sim, team2_sim), (team2_sim, team1_sim)])
                else:
                    trailing, leading = (team1_sim, team2_sim) if team1_score < team2_score else (team2_sim, team1_sim)
                    if random.random() < 0.75:
                        calling_team, other_team = trailing, leading
                    else:
                        calling_team, other_team = leading, trailing

                # How long for each team's boost (random independently)
                call_team_duration = random.randint(5, 10)
                opp_team_duration = random.randint(5, 10)

                # Apply boost for the next N attacks (track window)
                active_boosts.append({
                    'team': calling_team,
                    'boost': 2,
                    'start_attack': state.attack_number + 1,
                    'end_attack': state.attack_number + call_team_duration
                })
                active_boosts.append({
                    'team': other_team,
                    'boost': 1,
                    'start_attack': state.attack_number + 1,
                    'end_attack': state.attack_number + opp_team_duration
                })

                # Time skipped (5 to max), max doubles each timeout
                max_skip = 15 * (2 ** (timeout_count - 1))
                if max_skip > 600:
                    max_skip = 600
                skip_minutes = random.randint(5, max_skip)
                state.minute += skip_minutes
                state.record(
                    "strategic_timeout", calling_team,
                    f"Strategic timeout! {calling_team.name} calls it. "
                    f"Boosts: {calling_team.name} (+2 for {call_team_duration} attacks), "
                    f"{other_team.name} (+1 for {opp_team_duration} attacks). "
                    f"Play resumed after {skip_minutes} min.",
                    duration=skip_minutes, calling_boost=2, calling_attacks=call_team_duration,
                    opponent_boost=1, opponent_attacks=opp_team_duration,
                )
            # Set next strategic timeout
            next_strategic_timeout_attack += random.randint(10, 20)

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
