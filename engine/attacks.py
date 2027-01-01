"""Possession, temporary skill boosts and regular attack resolution."""

import random
from dataclasses import dataclass

from engine.match_state import MatchState
from engine.models import Team


@dataclass(frozen=True)
class AttackBoost:
    team: Team
    amount: int
    after_attack: int
    duration: int

    def applies_to(self, attack_number: int) -> bool:
        return self.after_attack < attack_number <= self.after_attack + self.duration


def _role_skills(team, boost):
    """Cap each player's boosted skill before combining the players by role."""
    chasers = sum(min(10, p.skill + boost) for p in team.players if p.role == "Chaser")
    beaters = sum(min(10, p.skill + boost) for p in team.players if p.role == "Beater")
    keeper = next(min(10, p.skill + boost) for p in team.players if p.role == "Keeper")
    return chasers, beaters, keeper


def get_attack_value(team, boost=0):
    chasers, beaters, keeper = _role_skills(team, boost)
    return chasers * 0.75 + beaters * 0.5 + keeper * 0.25


def get_defense_value(team, boost=0):
    chasers, beaters, keeper = _role_skills(team, boost)
    return chasers * 0.25 + beaters * 0.5 + keeper * 0.75


def boosts_for_attack(state: MatchState, active_boosts):
    """Use one set of boosts for the attack and any penalty that follows."""
    boosts = {team: 0 for team in state.teams}
    for boost in active_boosts:
        if boost.applies_to(state.attack_number):
            boosts[boost.team] += boost.amount
    return boosts


def _choose_sides(state: MatchState):
    attacking, defending = random.choice((state.teams, state.teams[::-1]))
    if defending is state.favored_team and random.random() < 0.20:
        state.record("referee_bias", defending, f"Referee bias! {defending.name} steals the attack.")
        return defending, attacking
    return attacking, defending


def play_attack(state: MatchState, boosts) -> None:
    attacking, defending = _choose_sides(state)
    attack = get_attack_value(attacking, boosts[attacking])
    defense = get_defense_value(defending, boosts[defending])
    state.record_attack(attacking, defending, scored=attack - defense > random.randint(-25, 35))
