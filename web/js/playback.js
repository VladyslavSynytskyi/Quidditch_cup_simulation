"use strict";

// Playback only reads the recorded match. The worker is reserved for new games.
class MatchPlayback {
  constructor(onFrame, onFinish) {
    this.onFrame = onFrame;
    this.onFinish = onFinish;
    this.speed = 1;
    this.stop();
  }

  stop() {
    clearTimeout(this.timer);
    this.match = null;
    this.frame = null;
    this.paused = false;
  }

  start(match) {
    this.stop();
    this.match = match;
    const emptyStats = () => ({
      attacks: 0, goals: 0, saves: 0, penalties_awarded: 0, penalties_scored: 0,
    });
    this.frame = {
      team1: match.team1, team2: match.team2,
      team1_stats: emptyStats(), team2_stats: emptyStats(),
      minute: 0, events: [],
    };
    this.onFrame(this.frame);
    this.schedule();
  }

  schedule() {
    clearTimeout(this.timer);
    if (this.match && !this.paused) {
      this.timer = setTimeout(() => this.tick(), 1000 / this.speed);
    }
  }

  setSpeed(speed) {
    this.speed = speed;
    this.schedule();
  }

  togglePause() {
    this.setPaused(!this.paused);
  }

  setPaused(paused) {
    if (!this.match || this.paused === paused) return;
    this.paused = paused;
    this.schedule();
    this.onFrame(this.frame);
  }

  tick() {
    const frame = this.frame;
    const event = this.match.events[frame.events.length];
    // Compress long breaks, but reveal same-minute events one at a time.
    frame.minute = Math.min(event.minute, Math.max(frame.minute + 1, event.minute - 4));
    if (frame.minute < event.minute) {
      this.onFrame(frame);
      this.schedule();
    } else {
      this.nextHighlight(undefined, true);
    }
  }

  // Only clock ticks request motion. A manual jump goes straight to its destination.
  nextHighlight(matches = () => true, timed = false) {
    if (!this.match) return false;
    const { events } = this.match;
    const frame = this.frame;
    let index = frame.events.length;
    while (index < events.length && !matches(events[index])) index++;
    if (index === events.length) return false;
    if (index === events.length - 1) {
      this.finish(timed);
      return true;
    }

    // Keep every intervening play in the stats and in the unfiltered feed.
    while (frame.events.length <= index) {
      const event = events[frame.events.length];
      frame.events.push(event);
      this.countEvent(event);
    }
    frame.minute = events[index].minute;
    this.onFrame(frame, events[index], timed);
    this.schedule();
    return true;
  }

  countEvent(event) {
    const { team1, team1_stats, team2_stats } = this.frame;
    const acting = event.team === team1 ? team1_stats : team2_stats;
    const opponent = event.team === team1 ? team2_stats : team1_stats;
    // Saves identify the defending side. Both penalty outcomes name the shooter.
    switch (event.type) {
      case "goal":
        acting.attacks++;
        acting.goals++;
        break;
      case "save":
        opponent.attacks++;
        acting.saves++;
        break;
      case "penalty_scored":
      case "penalty_saved":
        acting.penalties_awarded++;
        if (event.type === "penalty_scored") acting.penalties_scored++;
        break;
    }
  }

  finish(timed = false) {
    if (!this.match) return;
    const result = this.match;
    this.stop();
    this.onFinish(result, timed);
  }
}
