-- SpotMe Development Seed Data
-- 1. Global Exercise Library (32 curated exercises across weighted, bodyweight, timed, and distance types)

insert into public.exercises (
  owner_trainer_id, name, instructions, equipment, exercise_type, difficulty,
  primary_muscles, secondary_muscles, measurement_type
) values
  -- Barbell
  (null, 'Barbell Back Squat', 'Set bar on upper traps, brace core, descend until hip crease passes knee, drive evenly through mid-foot.', 'barbell', 'strength', 'intermediate', array['quads', 'glutes'], array['hamstrings', 'core'], 'weight_reps'),
  (null, 'Barbell Bench Press', 'Retract shoulder blades, lower bar under control to mid-chest, press vertically while keeping feet planted.', 'barbell', 'strength', 'intermediate', array['chest'], array['triceps', 'shoulders'], 'weight_reps'),
  (null, 'Conventional Deadlift', 'Hinge at hips with bar over mid-foot, brace lats and core, push floor away and lock out hips tall.', 'barbell', 'strength', 'advanced', array['hamstrings', 'glutes', 'back'], array['core', 'forearms'], 'weight_reps'),
  (null, 'Romanian Deadlift (RDL)', 'Maintain soft knees and neutral spine, push hips back until deep hamstring stretch, squeeze glutes to return.', 'barbell', 'hypertrophy', 'intermediate', array['hamstrings', 'glutes'], array['back'], 'weight_reps'),
  (null, 'Overhead Barbell Press', 'Squeeze glutes and brace ribs down, press bar overhead in a straight line and lock out stacked over shoulders.', 'barbell', 'strength', 'intermediate', array['shoulders'], array['triceps', 'core'], 'weight_reps'),
  (null, 'Bent-Over Barbell Row', 'Hinge to ~45 degrees, pull bar toward lower ribs while squeezing shoulder blades together.', 'barbell', 'hypertrophy', 'intermediate', array['back'], array['biceps', 'rear_delts'], 'weight_reps'),
  (null, 'Barbell Hip Thrust', 'Upper back braced on bench, drive through heels to full hip extension with a 1-second glute squeeze at top.', 'barbell', 'hypertrophy', 'beginner', array['glutes'], array['hamstrings'], 'weight_reps'),

  -- Dumbbell
  (null, 'Incline Dumbbell Press', 'Set bench to 30 degrees, lower dumbbells with elbows at ~45 degrees, press smoothly to lockout.', 'dumbbell', 'hypertrophy', 'beginner', array['chest'], array['shoulders', 'triceps'], 'weight_reps'),
  (null, 'Bulgarian Split Squat', 'Rear foot elevated on bench, descend vertically keeping front knee tracking over toes, drive up through front heel.', 'dumbbell', 'hypertrophy', 'intermediate', array['quads', 'glutes'], array['hamstrings', 'core'], 'weight_reps'),
  (null, 'Single-Arm Dumbbell Row', 'Support one hand on bench, pull dumbbell toward hip keeping torso square and lats engaged.', 'dumbbell', 'hypertrophy', 'beginner', array['back'], array['biceps'], 'weight_reps'),
  (null, 'Dumbbell Lateral Raise', 'Slight elbow bend, raise dumbbells in scapular plane to shoulder height with controlled 2-second lowering.', 'dumbbell', 'hypertrophy', 'beginner', array['shoulders'], array['traps'], 'weight_reps'),
  (null, 'Goblet Squat', 'Hold dumbbell vertically at chest, sit down between knees with upright torso.', 'dumbbell', 'strength', 'beginner', array['quads', 'glutes'], array['core'], 'weight_reps'),
  (null, 'Dumbbell Hammer Curl', 'Keep elbows pinned to ribs and palms facing inward; curl with zero torso swing.', 'dumbbell', 'hypertrophy', 'beginner', array['biceps'], array['forearms'], 'weight_reps'),
  (null, 'Walking Dumbbell Lunge', 'Step forward into 90/90 lunge, tap back knee lightly, drive through front foot into next stride.', 'dumbbell', 'hypertrophy', 'intermediate', array['quads', 'glutes'], array['hamstrings', 'calves'], 'weight_reps'),

  -- Cable & Machine
  (null, 'Lat Pulldown', 'Grip just outside shoulder width, depress shoulder blades, pull bar smoothly to upper chest.', 'cable', 'hypertrophy', 'beginner', array['back'], array['biceps'], 'weight_reps'),
  (null, 'Seated Cable Row', 'Sit tall with neutral spine, pull handle to lower sternum and pause briefly before controlled extension.', 'cable', 'hypertrophy', 'beginner', array['back'], array['biceps', 'rear_delts'], 'weight_reps'),
  (null, 'Cable Face Pull', 'Set rope at eye level, pull toward forehead while externally rotating thumbs backward.', 'cable', 'hypertrophy', 'beginner', array['rear_delts', 'back'], array['shoulders'], 'weight_reps'),
  (null, 'Cable Triceps Rope Pushdown', 'Pin elbows to sides, extend forearms fully and spread rope ends slightly at bottom.', 'cable', 'hypertrophy', 'beginner', array['triceps'], array[]::text[], 'weight_reps'),
  (null, 'Leg Press', 'Feet shoulder-width on sled, lower until knees reach ~90 degrees without lower back lifting off pad.', 'machine', 'hypertrophy', 'beginner', array['quads', 'glutes'], array['hamstrings'], 'weight_reps'),
  (null, 'Seated Leg Curl', 'Align knee joint with pivot, curl pad smoothly beneath seat and control the eccentric.', 'machine', 'hypertrophy', 'beginner', array['hamstrings'], array['calves'], 'weight_reps'),

  -- Kettlebell
  (null, 'Kettlebell Swing', 'Crisp hip hinge, hike bell high between thighs, snap hips forcefully to float bell to chest height.', 'kettlebell', 'plyometric', 'intermediate', array['glutes', 'hamstrings'], array['core', 'back'], 'weight_reps'),
  (null, 'Kettlebell Farmer Carry', 'Stand tall with packed shoulders and braced core; walk briskly for target distance without leaning.', 'kettlebell', 'strength', 'beginner', array['core', 'forearms'], array['traps', 'glutes'], 'distance_duration'),

  -- Bodyweight
  (null, 'Pull-Up', 'Start from dead hang, depress lats, pull chest toward bar, lower under full control.', 'bodyweight', 'strength', 'intermediate', array['back'], array['biceps', 'core'], 'bodyweight_reps'),
  (null, 'Push-Up', 'Rigid plank from head to heels, lower chest to an inch above floor with elbows at ~45 degrees.', 'bodyweight', 'strength', 'beginner', array['chest'], array['triceps', 'shoulders', 'core'], 'bodyweight_reps'),
  (null, 'Parallel Bar Dip', 'Lean slightly forward for chest bias, descend until upper arms are parallel, press to lockout.', 'bodyweight', 'strength', 'intermediate', array['chest', 'triceps'], array['shoulders'], 'bodyweight_reps'),
  (null, 'Hanging Knee Raise', 'Hang with engaged shoulders, curl pelvis upward toward ribs without swinging.', 'bodyweight', 'core', 'intermediate', array['core'], array['forearms'], 'bodyweight_reps'),

  -- Timed / Isometric / Mobility
  (null, 'Forearm Plank', 'Elbows under shoulders, squeeze glutes and tuck ribs toward pelvis; breathe steadily.', 'bodyweight', 'core', 'beginner', array['core'], array['shoulders', 'glutes'], 'duration'),
  (null, 'Side Plank', 'Stack hips and shoulders in a straight line; press forearm firmly into floor.', 'bodyweight', 'core', 'beginner', array['core'], array['shoulders', 'glutes'], 'duration'),
  (null, 'Wall Sit', 'Back flat against wall, thighs parallel to floor, weight balanced evenly through heels.', 'bodyweight', 'strength', 'beginner', array['quads'], array['glutes'], 'duration'),
  (null, 'Thoracic Spine Open Book', 'Lie on side with top knee pinned to foam roller; rotate upper shoulder smoothly toward floor.', 'bodyweight', 'mobility', 'beginner', array['back', 'shoulders'], array['core'], 'duration'),

  -- Distance & Cardio
  (null, 'Outdoor / Treadmill Run', 'Maintain conversational Zone 2 cadence or prescribed interval pace with relaxed shoulders.', 'cardio', 'cardio', 'beginner', array['quads', 'hamstrings', 'calves'], array['glutes', 'core'], 'distance_duration'),
  (null, 'Concept2 Ergometer Row', 'Drive through legs, hinge torso, finish with handle to lower ribs; reverse sequence smoothly.', 'cardio', 'cardio', 'beginner', array['back', 'quads'], array['hamstrings', 'core', 'biceps'], 'distance_duration')
on conflict do nothing;
