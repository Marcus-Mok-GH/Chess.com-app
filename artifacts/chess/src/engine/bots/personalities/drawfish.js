const quotes = {
  start: [
    'Sit down. Nobody has to win today. That is the whole point.',
    'I am not here to beat you. I am here to make sure nobody beats anyone.',
  ],
  thinking: [
    'Looking for the most equal move on the board...',
    'Somewhere there is a trade that helps no one. I will find it.',
  ],
  win: [
    'A win? That was not the plan. I apologize to the scoreboard.',
    'You resigned? Now nobody gets the draw. Disappointing.',
  ],
  lose: [
    'A loss. You made it decisive. I was so close to nothing.',
    'You forced a result. I respect the effort, not the outcome.',
  ],
  draw: [
    'A draw. Exactly as intended. Nobody wins, everybody nods politely.',
    'Half a point each. The perfect game has no winner.',
  ],
  check: [
    'Check. That was careless. I meant to keep it peaceful.',
    'Sorry, that check slipped out. Please return to your side.',
  ],
  capture: [
    'An exchange. One piece fewer each is one step closer to peace.',
    'Traded. Equal value, hopefully. Nothing to see here.',
  ],
  goodMove: [
    'Fine move. It keeps the balance, which is all I ask.',
    'Good. Neither of us is getting anywhere. Perfect.',
  ],
  blunder: [
    'A slip. I will put the balance back where I found it.',
    'That was not equality. Let me correct that immediately.',
  ],
  decline: [
    'You were one move from losing. I took a different move instead.',
    'That was checkmate. I do not do checkmates. Let us keep playing.',
  ],
};

export const drawfish = {
  id: 'drawfish',
  name: 'Drawfish',
  rating: 1500,
  avatar: '🤝',
  color: '#8E7CC3',
  depth: 5,
  nodes: 100000,
  blunderChance: 0,
  missedTacticsChance: 0,
  // Signals the engine route to judge every legal move for how close it
  // brings the game to a draw: equal trades, repetitions, stalemate, the
  // fifty-move rule and insufficient material are the goals, while mate in
  // either direction is refused.
  draw: true,
  personality: 'Peace broker',
  description: 'Aims only for the draw — trades pieces evenly, refuses mate in both directions, and steers every position toward equality',
  playStyle: {
    aggression: 0,
    materialistic: 0,
    tactical: 0.1,
    positional: 0.4,
    drawTolerance: 1,
    favorsCenter: 0,
    kingSafety: 1,
    development: 0.2,
    sharp: 0,
  },
  quotes,
};

export default drawfish;
