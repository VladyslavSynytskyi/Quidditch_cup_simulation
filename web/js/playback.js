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
      this.timer = setTimeout(() => this.tick(), 500 / this.speed);
    }
  }

  setSpeed(speed) {
    this.speed = speed;
    this.schedule();
  }

  togglePause() {
    if (!this.match) return;
    this.paused = !this.paused;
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
    } else if (frame.events.length + 1 === this.match.events.length) {
      // The final event ends the game. Use the engine's complete report.
      this.finish();
      return;
    } else {
      frame.events.push(event);
      this.countEvent(event);
      this.onFrame(frame, event);
    }
    this.schedule();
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

  finish() {
    if (!this.match) return;
    const result = this.match;
    this.stop();
    this.onFinish(result);
  }
}
