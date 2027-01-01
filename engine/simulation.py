"""Run matches without reading input or writing to the terminal."""

import random

from engine.match_state import MatchState
from engine.results import MatchResult


def get_attack_value(team, boost = 0):
    chaser_skill = sum(min(10, p.skill + boost) for p in team.players if p.role == "Chaser") * 0.75
    beater_skill = sum(min(10, p.skill + boost) for p in team.players if p.role == "Beater") * 0.5
    keeper_skill = next(min(10, p.skill + boost) for p in team.players if p.role == "Keeper") * 0.25
    return chaser_skill + beater_skill + keeper_skill

def get_defense_value(team, boost = 0):
    chaser_skill = sum(min(10, p.skill + boost) for p in team.players if p.role == "Chaser") * 0.25
    beater_skill = sum(min(10, p.skill + boost) for p in team.players if p.role == "Beater") * 0.5
    keeper_skill = next(min(10, p.skill + boost) for p in team.players if p.role == "Keeper") * 0.75
    return chaser_skill + beater_skill + keeper_skill

def get_seeker_skill(team):
    return next(p.skill for p in team.players if p.role == "Seeker")

def simulate_match_detailed(team1, team2, time_limit=None) -> MatchResult:
    """Play one match without terminal output and retain its full event history."""

    state = MatchState(team1, team2)
    team1_sim, team2_sim = state.teams
    ref_bias = state.conditions.referee_bias
    min_step, max_step = state.conditions.step_range

    # Schedule the first penalty check before the first strategic timeout check.
    next_penalty_attack = random.randint(1, 10)
    next_strategic_timeout_attack = random.randint(10, 20)
    timeout_count = 0
    active_boosts = []

    team1_seeker_skill = get_seeker_skill(team1_sim)
    team2_seeker_skill = get_seeker_skill(team2_sim)
    total_seeker_skill = team1_seeker_skill + team2_seeker_skill

    weather_break = state.conditions.weather_break
    if weather_break:
        next_timeout_break = weather_break["per_attacks"]
        timeout_break_length = weather_break["length"]
        condition = weather_break["condition"]

    while True:
        # Advance time randomly
        step = random.randint(min_step, max_step)
        state.minute += step

        if time_limit and state.minute > time_limit:
            state.minute = time_limit
            state.record("time_limit", None, "Snitch was not caught (time ran out).")
            break

        # Snitch logic
        if total_seeker_skill > 0:
            snitch_threshold = total_seeker_skill * 0.001
            if random.random() < snitch_threshold:
                # Determine who caught it
                winner = random.randint(1, total_seeker_skill)
                state.record_catch(team1_sim if winner <= team1_seeker_skill else team2_sim)
                break

        # -- Timeout break logic (only for Cloudy, Sunny, Rainy) --
        if (weather_break and next_timeout_break and state.attack_number > 0
                and state.attack_number % next_timeout_break == 0
                and (time_limit is None or state.minute + timeout_break_length < time_limit)):
            if condition == "Cloudy":
                if random.random() < 0.05:
                    state.minute += timeout_break_length
                    state.record("weather_timeout", None,
                                 f"Fan interference timeout for {timeout_break_length} min (Cloudy).",
                                 weather=condition, duration=timeout_break_length)
            elif condition == "Sunny":
                if random.random() < 0.20:
                    state.minute += timeout_break_length
                    state.record("weather_timeout", None,
                                 f"Water break for {timeout_break_length} min (Sunny).",
                                 weather=condition, duration=timeout_break_length)
            elif condition == "Rainy":
                if random.random() < 0.10:
                    state.minute += timeout_break_length
                    state.record("weather_timeout", None,
                                 f"Lightning risk timeout for {timeout_break_length} min (Rainy).",
                                 weather=condition, duration=timeout_break_length)

        # Randomly select attacking team
        attacking, defending = (team1_sim, team2_sim) if random.choice([True, False]) else (team2_sim, team1_sim)
        state.attack_number += 1

        # Referee bias: attempt to steal attack if not already chosen
        if ref_bias:
            biased_team = team1_sim if team1_sim.name == ref_bias else team2_sim
            if attacking != biased_team and random.random() < 0.20:
                attacking, defending = defending, attacking
                state.record("referee_bias", biased_team, f"Referee bias! {biased_team.name} steals the attack.")

        # Find current attack number
        current_attack = state.attack_number
        boost_map = {team1_sim: 0, team2_sim: 0}
        for boost in active_boosts:
            if boost['start_attack'] <= current_attack <= boost['end_attack']:
                boost_map[boost['team']] += boost['boost']

        attacking_boost = boost_map[attacking]
        defending_boost = boost_map[defending]
        attack_val = get_attack_value(attacking, attacking_boost)
        defense_val = get_defense_value(defending, defending_boost)
        diff = attack_val - defense_val
        random_threshold = random.randint(-25, 35)

        state.record_attack(attacking, defending, scored=diff > random_threshold)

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
                if ref_bias:
                    biased_team = team1_sim if team1_sim.name == ref_bias else team2_sim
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

                # Apply boosts, if any, for this attack
                boost_map = {team1_sim: 0, team2_sim: 0}
                current_attack = state.attack_number
                for boost in active_boosts:
                    if boost['start_attack'] <= current_attack <= boost['end_attack']:
                        boost_map[boost['team']] += boost['boost']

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
