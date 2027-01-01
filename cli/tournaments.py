"""Interactive tournament controls and terminal reports."""

from cli.matches import print_match_result
from engine.brackets import knockout_winner, qualifiers_per_group
from engine.standings import ranked_names
from engine.tournaments import Tournament


def select_tournament_size():
    try:
        size = int(input("How many teams do you want to simulate? (4/16/32/64): ").strip())
    except ValueError:
        print("Please enter a valid number (4, 16, 32, or 64).")
        return None
    if size not in (4, 16, 32, 64):
        print("Invalid number of teams. Please enter 4, 16, 32, or 64.")
        return None
    return size


def select_group_rules():
    """Return True for Standard, False for Canon, or None for invalid input."""
    style = input("Group rules (standard/canon): ").strip().lower()
    if style in ("standard", "fifa"):
        return True
    if style == "canon":
        return False
    print("Invalid input. Please enter 'standard' or 'canon'.")
    return None


def print_schedule(schedule, teams):
    print("\n--- Tournament Schedule ---")
    for i, (a, b) in enumerate(schedule, 1):
        print(f"{i}. {teams[a].name} vs {teams[b].name}")


def print_results_table(results):
    print("{:<12} {:<6} {:<8} {:<8} {:<8}".format("Team", "Points", "Scored", "Conceded", "Diff"))
    for name in ranked_names(results):
        stats = results[name]
        print("{:<12} {:<6} {:<8} {:<8} {:<8}".format(
            name, stats["points"], stats["scored"], stats["conceded"], stats["diff"]))


def display_teams(teams_dict):
    print("\n=== PARTICIPATING TEAMS ===")
    for name, team in teams_dict.items():
        print(f"\n{name}")
        for player in team.players:
            print(f"  {player.role}: {player.name}, skill {player.skill}")
    print("\n" + "="*40)


def display_groups(groups):
    print("\n=== GROUPS ===")
    for idx, group in enumerate(groups, 1):
        print(f"Group {idx}: {', '.join(group)}")


def display_bracket(pairs, round_title):
    print(f"\n=== {round_title.upper()} ===")
    for idx, (a, b) in enumerate(pairs, 1):
        print(f"  Match {idx}: {a} vs {b}")


def _show_skills(cup, house=False):
    if not house:
        print("\n--- Initial Skills ---")
    for name in cup.next_fixture:
        print(f"\nPlayer skills for {name}:" if house else f"\n{name}:")
        for player in cup.teams[name].players:
            print(f"{player.name}: {player.skill}")


def _play_match(cup, house=False):
    result = cup.simulate_next()
    print_match_result(result)
    away = f"{result.team2} {result.team2_score}" if house else f"{result.team2_score} {result.team2}"
    score = f"{result.team1} {result.team1_score} - {away}"
    if result.snitch_catcher is None:
        print(f"  {score}  (Match is concluded with no snitch caught)")
    else:
        print(f"  Result: {score}  (Snitch caught by: {result.snitch_catcher})")
    return result


def tournament_4_teams():
    print("Starting a 4-team Quidditch tournament!")
    cup = Tournament.house_cup()
    group = cup.current_round
    print_schedule(group.fixtures, cup.teams)
    print("\n--- Let the matches begin! ---")
    for number, (a, b) in enumerate(group.fixtures, 1):
        input(f"\nPress Enter to simulate Match {number}: {a} vs {b}...")
        _show_skills(cup, house=True)
        print(f"\nSimulating: {a} vs {b}")
        _play_match(cup, house=True)
        print("\nFinal tournament standings:" if cup.stage == "complete" else "\nCurrent tournament standings:")
        print_results_table(group.standings)


def _play_group(cup):
    group = cup.current_round
    table = group.standings
    print(f"\n-- Group: {', '.join(table)} --")
    while cup.current_round is group:
        a, b = cup.next_fixture
        print(f"\nPress Enter to simulate match: {a} vs {b}...")
        _show_skills(cup)
        input()
        _play_match(cup)
        print("\nCurrent standings:" if group.next_fixture else "\nFinal group standings:")
        for i, name in enumerate(ranked_names(table), 1):
            stats = table[name]
            snitches = ""
            if not cup.fifa_style:
                snitches = (f"{stats['snitches caught']} snitches caught in the total of "
                            f"{stats['total snitch catching time']} minutes, ")
            print(f" {i}. {name} ({stats['points']} pts, {snitches}{stats['diff']} diff, "
                  f"{stats['scored']} for, {stats['conceded']} conceded)")


def round_robin_group(group_names, teams_dict):
    cup = Tournament({name: teams_dict[name] for name in group_names})
    _play_group(cup)
    return ranked_names(cup.rounds[0].standings)[:qualifiers_per_group(cup.fifa_style)]


def canon_group(group_names, teams_dict):
    cup = Tournament({name: teams_dict[name] for name in group_names}, fifa_style=False)
    _play_group(cup)
    return cup.champion, cup.rounds[0].standings[cup.champion]


def run_tournament(num_teams, fifa_style=True):
    print(f"\n=== QUIDDITCH WORLD CUP: {num_teams} TEAMS ===")
    cup = Tournament.world_cup(num_teams, fifa_style)
    display_teams(cup.teams)
    input("\nPress Enter to continue to group draw...")
    groups = [list(group.standings) for group in cup.rounds]
    display_groups(groups)
    input("\nPress Enter to begin group simulations...")
    for idx, group in enumerate(groups, 1):
        input(f"\nPress Enter to simulate all matches in GROUP {idx} ({', '.join(group)}):")
        print(f"\n===== GROUP {idx} =====")
        _play_group(cup)

    input("\nAll group stages complete! Press Enter to advance to the playoffs...")
    while cup.current_round:
        current = cup.current_round
        display_bracket(current.fixtures, current.title)
        input(f"\nPress Enter to simulate {current.title} matches...")
        for idx, (a, b) in enumerate(current.fixtures, 1):
            print(f"Press Enter to simulate {current.title} Match {idx}: {a} vs {b}...")
            _show_skills(cup)
            input()
            result = _play_match(cup)
            winner = knockout_winner(result)
            if result.team1_score == result.team2_score:
                print(f"    Tie! {winner} wins as Seeker caught the Snitch.")
            print(f"    Winner: {winner}\n")

    print(f"\n=== CHAMPION: {cup.champion} ===\n")
    print(f"🏆 {cup.champion} WINS THE QUIDDITCH WORLD CUP! 🏆")
