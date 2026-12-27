import copy
import random

from random_factors import apply_all_factors
from results import MatchEvent, MatchResult, MatchStatistics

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

    # Deep copy for temp modification
    team1_sim = copy.deepcopy(team1)
    team2_sim = copy.deepcopy(team2)

    # Track original skills for normalization
    player_base_skills = {id(p): p.skill for p in team1_sim.players + team2_sim.players}

    # Apply all factors, get per-player deltas and descriptions
    player_deltas, applied_factors, ref_bias, time_step_range, timeouts = apply_all_factors(team1_sim, team2_sim)
    min_step, max_step = time_step_range

    # Normalize: sum deltas for each player, clamp to [1, 10]
    for p in team1_sim.players + team2_sim.players:
        eff_skill = player_base_skills[id(p)] + sum(player_deltas[id(p)])
        p.skill = max(1, min(10, eff_skill))

    next_penalty_attack = random.randint(1, 10)
    stats = {team1_sim: MatchStatistics(), team2_sim: MatchStatistics()}

    time = 0
    team1_score = 0
    team2_score = 0
    events = []
    snitch_catcher = None

    def record(event_type, team, description, points=0, **details):
        events.append(MatchEvent(
            minute=time, type=event_type, team=team, points=points,
            score=(team1_score, team2_score), description=description, details=details,
        ))

    # Strategic timeout mechanics
    next_strategic_timeout_attack = random.randint(10, 20)
    timeout_count = 0
    active_boosts = []  # Each item: dict(team, boost, start, end)
    attack_counter = 0  # Total number of attacks performed

    team1_seeker_skill = get_seeker_skill(team1_sim)
    team2_seeker_skill = get_seeker_skill(team2_sim)
    total_seeker_skill = team1_seeker_skill + team2_seeker_skill

    next_timeout_break = None
    timeout_break_length = None
    timeout_breaks = [t for t in timeouts if 'per_attacks' in t]
    if timeout_breaks:
        next_timeout_break = timeout_breaks[0]['per_attacks']
        timeout_break_length = timeout_breaks[0]['length']
        condition = timeout_breaks[0]['condition']

    while True:
        
        # Advance time randomly
        step = random.randint(min_step, max_step)
        time += step

        if time_limit and time > time_limit:
            time = time_limit
            record("time_limit", None, "Snitch was not caught (time ran out).")
            break

        # Snitch logic 
        if total_seeker_skill > 0:
            snitch_threshold = total_seeker_skill * 0.001
            if random.random() < snitch_threshold:
                # Determine who caught it
                winner = random.randint(1, total_seeker_skill)
                if winner <= team1_seeker_skill:
                    team1_score += 150
                    snitch_catcher = team1_sim.name
                else:
                    team2_score += 150
                    snitch_catcher = team2_sim.name
                record("snitch_caught", snitch_catcher,
                       f"{snitch_catcher}'s Seeker catches the Snitch! (+150 points)", points=150)
                break

        # -- Timeout break logic (only for Cloudy, Sunny, Rainy) --
        if next_timeout_break and attack_counter > 0 and attack_counter % next_timeout_break == 0 and (time_limit is None or time + timeout_break_length < time_limit):
            if condition == "Cloudy":
                if random.random() < 0.05:
                    time += timeout_break_length
                    record("weather_timeout", None, f"Fan interference timeout for {timeout_break_length} min (Cloudy).",
                           weather=condition, duration=timeout_break_length)
            elif condition == "Sunny":
                if random.random() < 0.20:
                    time += timeout_break_length
                    record("weather_timeout", None, f"Water break for {timeout_break_length} min (Sunny).",
                           weather=condition, duration=timeout_break_length)
            elif condition == "Rainy":
                if random.random() < 0.10:
                    time += timeout_break_length
                    record("weather_timeout", None, f"Lightning risk timeout for {timeout_break_length} min (Rainy).",
                           weather=condition, duration=timeout_break_length)

        # Randomly select attacking team
        attacking, defending = (team1_sim, team2_sim) if random.choice([True, False]) else (team2_sim, team1_sim)
        attack_counter += 1

        # Referee bias: attempt to steal attack if not already chosen
        if ref_bias:
            biased_team = team1_sim if team1_sim.name == ref_bias else team2_sim
            if attacking != biased_team and random.random() < 0.20:
                attacking, defending = defending, attacking
                record("referee_bias", biased_team.name, f"Referee bias! {biased_team.name} steals the attack.")

        stats[attacking].attacks += 1

        # Find current attack number
        current_attack = attack_counter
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

        if diff > random_threshold:
            # Goal scored
            if attacking == team1_sim:
                team1_score += 10
            else:
                team2_score += 10
            stats[attacking].goals += 1
            record("goal", attacking.name, f"{attacking.name} scores a goal! ({team1_score}-{team2_score})", points=10)
        else:
            stats[defending].saves += 1
            record("save", defending.name, f"{defending.name} makes a big save!")

        # Check for strategic timeout
        if not time_limit and attack_counter == next_strategic_timeout_attack:
            if random.random() < 0.20:  # 20% chance
                timeout_count += 1
                # Who calls it?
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
                    'start_attack': attack_counter + 1,
                    'end_attack': attack_counter + call_team_duration
                })
                active_boosts.append({
                    'team': other_team,
                    'boost': 1,
                    'start_attack': attack_counter + 1,
                    'end_attack': attack_counter + opp_team_duration
                })

                # Time skipped (5 to max), max doubles each timeout
                max_skip = 15 * (2 ** (timeout_count - 1))
                if max_skip > 600:
                    max_skip = 600
                skip_minutes = random.randint(5, max_skip)
                time += skip_minutes
                record(
                    "strategic_timeout", calling_team.name,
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
        if attack_counter == next_penalty_attack:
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
                current_attack = attack_counter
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
                    # Track stats
                    stats[penalty_team].penalties_awarded += 1
                    prefix = f"Penalty for {penalty_team.name}! {chaser.name} vs {keeper.name}: "
                    if roll <= chaser_skill:
                        if penalty_team == team1_sim:
                            team1_score += 10
                        else:
                            team2_score += 10
                        stats[penalty_team].penalties_scored += 1
                        record("penalty_scored", penalty_team.name, prefix + f"GOAL! ({team1_score}-{team2_score})",
                               points=10, chaser=chaser.name, keeper=keeper.name)
                    else:
                        record("penalty_saved", penalty_team.name, prefix + f"SAVED by {keeper.name}!",
                               chaser=chaser.name, keeper=keeper.name)
                else:
                    raise ValueError("No chasers?!")

            # Schedule next penalty check
            next_penalty_attack += random.randint(1, 10)

    return MatchResult(
        team1=team1_sim.name, team2=team2_sim.name,
        team1_score=team1_score, team2_score=team2_score,
        snitch_catcher=snitch_catcher, duration=time,
        team1_stats=stats[team1_sim], team2_stats=stats[team2_sim],
        random_factors=applied_factors, events=events,
    )


def simulate_match(team1, team2, time_limit=None):
    """Preserve the CLI report and four-value return for existing callers."""
    result = simulate_match_detailed(team1, team2, time_limit)
    print("\n--- Random Factors Applied ---")
    for factor in result.random_factors:
        print(factor)

    print("\n--- Match Result ---")
    print(f"{result.team1}: {result.team1_score} - {result.team2}: {result.team2_score}")
    if result.snitch_catcher is None:
        print(result.events[-1].description)
    else:
        print(f"Snitch caught by: {result.snitch_catcher}")
    print(f"Total match time: {result.duration} minutes")

    teams = [(result.team1, result.team1_stats), (result.team2, result.team2_stats)]
    print("\n--- Match Statistics ---")
    for name, stats in teams:
        print(f"{name}: {stats.attacks} attacks, {stats.goals} goals, {stats.attacks - stats.goals} misses")

    print("\n--- Penalty Statistics ---")
    for name, stats in teams:
        print(f"{name}: {stats.penalties_awarded} awarded, {stats.penalties_scored} scored")

    print("\n--- Match Highlights ---")
    for event in result.events:
        if event.type != "time_limit":
            print(f"{event.minute}': {event.description}")

    return result.team1_score, result.team2_score, result.snitch_catcher, result.duration
