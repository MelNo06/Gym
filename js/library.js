// Built-in exercise list. Format: name | type | equipment | muscle
// Types: weight (kg x reps), bw (bodyweight reps), wbw (bodyweight + added kg),
//        abw (bodyweight - assistance), time (duration), dist (distance + time)
const RAW = `
Bench Press|weight|barbell|chest
Incline Bench Press|weight|barbell|chest
Decline Bench Press|weight|barbell|chest
Close-Grip Bench Press|weight|barbell|triceps
Bench Press (Dumbbell)|weight|dumbbell|chest
Incline Bench Press (Dumbbell)|weight|dumbbell|chest
Decline Bench Press (Dumbbell)|weight|dumbbell|chest
Bench Press (Smith Machine)|weight|smith machine|chest
Incline Bench Press (Smith Machine)|weight|smith machine|chest
Chest Press (Machine)|weight|machine|chest
Incline Chest Press (Machine)|weight|machine|chest
Chest Fly (Dumbbell)|weight|dumbbell|chest
Incline Chest Fly (Dumbbell)|weight|dumbbell|chest
Chest Fly (Machine)|weight|machine|chest
Cable Crossover|weight|cable|chest
Low-to-High Cable Fly|weight|cable|chest
Push-Up|wbw|bodyweight|chest
Dip|wbw|bodyweight|chest
Dip (Assisted)|abw|machine|chest
Pull-Up|wbw|bodyweight|lats
Chin-Up|wbw|bodyweight|lats
Neutral-Grip Pull-Up|wbw|bodyweight|lats
Pull-Up (Assisted)|abw|machine|lats
Lat Pulldown|weight|cable|lats
Close-Grip Lat Pulldown|weight|cable|lats
Neutral-Grip Lat Pulldown|weight|cable|lats
Straight-Arm Pulldown|weight|cable|lats
Lat Pulldown (Machine)|weight|machine|lats
Bent-Over Row|weight|barbell|upper-back
Pendlay Row|weight|barbell|upper-back
T-Bar Row|weight|barbell|upper-back
Dumbbell Row|weight|dumbbell|upper-back
Chest-Supported Row (Dumbbell)|weight|dumbbell|upper-back
Seated Cable Row|weight|cable|upper-back
Seated Row (Machine)|weight|machine|upper-back
Chest-Supported Row (Machine)|weight|machine|upper-back
Single-Arm Cable Row|weight|cable|upper-back
Inverted Row|wbw|bodyweight|upper-back
Deadlift|weight|barbell|lower-back
Sumo Deadlift|weight|barbell|glutes
Rack Pull|weight|barbell|upper-back
Trap Bar Deadlift|weight|barbell|quads
Back Extension|wbw|bodyweight|lower-back
Good Morning|weight|barbell|hamstrings
Shrug|weight|barbell|traps
Shrug (Dumbbell)|weight|dumbbell|traps
Face Pull|weight|cable|rear-delts
Overhead Press|weight|barbell|front-delts
Push Press|weight|barbell|front-delts
Seated Overhead Press|weight|barbell|front-delts
Shoulder Press (Dumbbell)|weight|dumbbell|front-delts
Arnold Press|weight|dumbbell|front-delts
Shoulder Press (Machine)|weight|machine|front-delts
Shoulder Press (Smith Machine)|weight|smith machine|front-delts
Lateral Raise (Dumbbell)|weight|dumbbell|side-delts
Lateral Raise (Cable)|weight|cable|side-delts
Lateral Raise (Machine)|weight|machine|side-delts
Front Raise (Dumbbell)|weight|dumbbell|front-delts
Front Raise (Cable)|weight|cable|front-delts
Reverse Fly (Dumbbell)|weight|dumbbell|rear-delts
Reverse Fly (Machine)|weight|machine|rear-delts
Reverse Fly (Cable)|weight|cable|rear-delts
Upright Row|weight|barbell|side-delts
Barbell Curl|weight|barbell|biceps
EZ-Bar Curl|weight|barbell|biceps
Dumbbell Curl|weight|dumbbell|biceps
Hammer Curl|weight|dumbbell|biceps
Incline Dumbbell Curl|weight|dumbbell|biceps
Concentration Curl|weight|dumbbell|biceps
Preacher Curl|weight|barbell|biceps
Preacher Curl (Machine)|weight|machine|biceps
Cable Curl|weight|cable|biceps
Bayesian Curl|weight|cable|biceps
Spider Curl|weight|dumbbell|biceps
Biceps Curl (Machine)|weight|machine|biceps
Triceps Pushdown|weight|cable|triceps
Triceps Rope Pushdown|weight|cable|triceps
Overhead Triceps Extension (Cable)|weight|cable|triceps
Overhead Triceps Extension (Dumbbell)|weight|dumbbell|triceps
Skull Crusher|weight|barbell|triceps
Skull Crusher (Dumbbell)|weight|dumbbell|triceps
Triceps Kickback|weight|dumbbell|triceps
Triceps Dip (Machine)|weight|machine|triceps
Triceps Extension (Machine)|weight|machine|triceps
Bench Dip|wbw|bodyweight|triceps
Diamond Push-Up|wbw|bodyweight|triceps
JM Press|weight|barbell|triceps
Wrist Curl|weight|barbell|forearms
Reverse Wrist Curl|weight|barbell|forearms
Reverse Curl|weight|barbell|forearms
Farmer's Walk|weight|dumbbell|forearms
Dead Hang|time|bodyweight|forearms
Squat|weight|barbell|quads
Front Squat|weight|barbell|quads
Pause Squat|weight|barbell|quads
Box Squat|weight|barbell|quads
Squat (Smith Machine)|weight|smith machine|quads
Goblet Squat|weight|dumbbell|quads
Hack Squat|weight|machine|quads
Pendulum Squat|weight|machine|quads
Leg Press|weight|machine|quads
Single-Leg Press|weight|machine|quads
Leg Extension|weight|machine|quads
Bulgarian Split Squat|weight|dumbbell|quads
Lunge (Dumbbell)|weight|dumbbell|quads
Lunge (Barbell)|weight|barbell|quads
Walking Lunge|weight|dumbbell|quads
Step-Up|weight|dumbbell|quads
Sissy Squat|wbw|bodyweight|quads
Pistol Squat|wbw|bodyweight|quads
Bodyweight Squat|bw|bodyweight|quads
Romanian Deadlift|weight|barbell|hamstrings
Romanian Deadlift (Dumbbell)|weight|dumbbell|hamstrings
Stiff-Leg Deadlift|weight|barbell|hamstrings
Single-Leg Romanian Deadlift|weight|dumbbell|hamstrings
Lying Leg Curl|weight|machine|hamstrings
Seated Leg Curl|weight|machine|hamstrings
Nordic Curl|wbw|bodyweight|hamstrings
Glute-Ham Raise|wbw|bodyweight|hamstrings
Hip Thrust|weight|barbell|glutes
Hip Thrust (Machine)|weight|machine|glutes
Glute Bridge|weight|barbell|glutes
Cable Kickback|weight|cable|glutes
Hip Abduction (Machine)|weight|machine|abductors
Hip Adduction (Machine)|weight|machine|adductors
Cable Pull-Through|weight|cable|glutes
Standing Calf Raise|weight|machine|calves
Seated Calf Raise|weight|machine|calves
Calf Press (Leg Press)|weight|machine|calves
Calf Raise (Smith Machine)|weight|smith machine|calves
Single-Leg Calf Raise|wbw|bodyweight|calves
Tibialis Raise|weight|machine|calves
Crunch|wbw|bodyweight|abs
Cable Crunch|weight|cable|abs
Crunch (Machine)|weight|machine|abs
Sit-Up|wbw|bodyweight|abs
Hanging Leg Raise|bw|bodyweight|abs
Hanging Knee Raise|bw|bodyweight|abs
Captain's Chair Leg Raise|bw|bodyweight|abs
Lying Leg Raise|bw|bodyweight|abs
Ab Wheel Rollout|bw|bodyweight|abs
Russian Twist|weight|dumbbell|abs
Cable Woodchopper|weight|cable|abs
Pallof Press|weight|cable|abs
Plank|time|bodyweight|abs
Side Plank|time|bodyweight|abs
L-Sit|time|bodyweight|abs
Toes-to-Bar|bw|bodyweight|abs
Dragon Flag|bw|bodyweight|abs
Muscle-Up|wbw|bodyweight|lats
Kettlebell Swing|weight|kettlebell|glutes
Turkish Get-Up|weight|kettlebell|full-body
Clean|weight|barbell|full-body
Power Clean|weight|barbell|full-body
Clean and Jerk|weight|barbell|full-body
Snatch|weight|barbell|full-body
Thruster|weight|barbell|full-body
Burpee|bw|bodyweight|full-body
Sled Push|weight|other|full-body
Band Pull-Apart|bw|band|rear-delts
Landmine Press|weight|barbell|front-delts
Cable External Rotation|weight|cable|side-delts
Running|dist|other|cardio
Treadmill|dist|machine|cardio
Cycling|dist|other|cardio
Stationary Bike|dist|machine|cardio
Rowing Machine|dist|machine|cardio
Elliptical|dist|machine|cardio
Stair Climber|time|machine|cardio
Jump Rope|time|other|cardio
Swimming|dist|other|cardio
Walking|dist|other|cardio
`;

export const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Categories: [id, name, default colour]. Each has one colour, which can be changed under Me. */
export const FAMILIES = [['push', 'Push', 'green'], ['pull', 'Pull', 'orange'], ['legs', 'Legs', 'indigo'], ['other', 'Other', 'grey'], ['cardio', 'Cardio', 'cyan']]
  .map(([id, name, color]) => ({ id, name, color }));

/** Every muscle an exercise can train, and the category that decides its colour. */
export const MUSCLES = [
  ['chest', 'Chest', 'push'], ['front-delts', 'Front delts', 'push'], ['triceps', 'Triceps', 'push'],
  ['lats', 'Lats', 'pull'], ['upper-back', 'Upper back', 'pull'], ['traps', 'Traps', 'pull'], ['rear-delts', 'Rear delts', 'pull'],
  ['lower-back', 'Lower back', 'pull'], ['biceps', 'Biceps', 'pull'],
  ['quads', 'Quads', 'legs'], ['hamstrings', 'Hamstrings', 'legs'], ['glutes', 'Glutes', 'legs'], ['adductors', 'Adductors', 'legs'],
  ['abductors', 'Abductors', 'legs'], ['calves', 'Calves', 'legs'],
  ['side-delts', 'Side delts', 'other'], ['forearms', 'Forearms', 'other'], ['abs', 'Abs', 'other'], ['full-body', 'Full body', 'other'],
  ['cardio', 'Cardio', 'cardio'],
].map(([id, name, family]) => ({ id, name, family }));

/** Trained one arm or leg at a time: these start out with left and right logged separately. */
const ONE_SIDED = new Set(['Dumbbell Row', 'Single-Arm Cable Row', 'Concentration Curl', 'Single-Leg Press', 'Bulgarian Split Squat', 'Step-Up',
  'Pistol Squat', 'Single-Leg Romanian Deadlift', 'Cable Kickback', 'Single-Leg Calf Raise', 'Side Plank']);

export const LIBRARY = RAW.trim().split('\n').map(line => {
  const [name, type, equip, muscle] = line.split('|');
  return { id: 'lib-' + slug(name), name, type, equip, group: muscle, notes: '', builtin: true, ...(ONE_SIDED.has(name) ? { sides: true } : {}) };
});
