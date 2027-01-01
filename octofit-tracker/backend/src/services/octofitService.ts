import { Activity, Team, User, Workout } from '../models/index.js';
import mongoose from 'mongoose';

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

type ActivityInput = {
  userId?: unknown;
  teamId?: unknown;
  type?: unknown;
  minutes?: unknown;
};

type TeamInput = {
  name?: unknown;
  mascot?: unknown;
  members?: unknown;
};

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(input: unknown) {
  const body = (input ?? {}) as ActivityInput;
  const userId = typeof body.userId === 'string' ? body.userId : '';
  const teamId = typeof body.teamId === 'string' ? body.teamId : '';
  const type = typeof body.type === 'string' ? body.type.trim() : '';
  const minutes = typeof body.minutes === 'number' ? body.minutes : Number.NaN;

  if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(teamId)) {
    throw httpError(400, 'A valid userId and teamId are required');
  }
  if (!type || !Number.isFinite(minutes) || minutes < 0) {
    throw httpError(400, 'A valid activity type and minutes are required');
  }

  const [user, team] = await Promise.all([
    User.findById(userId).lean(),
    Team.findById(teamId).lean(),
  ]);
  if (!user || !team) {
    throw httpError(404, 'User or team not found');
  }

  const activity = await Activity.create({
    user: user._id,
    team: team._id,
    type,
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
  return activity.toObject();
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(input: unknown) {
  const body = (input ?? {}) as TeamInput;
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) throw httpError(400, 'Team name is required');

  const mascot = typeof body.mascot === 'string' ? body.mascot : '';
  const members = Array.isArray(body.members) ? body.members : [];
  for (const member of members) {
    if (typeof member !== 'string' || !mongoose.isValidObjectId(member)) {
      throw httpError(400, 'Team members must contain valid user IDs');
    }
  }

  const team = await Team.create({ name, mascot, members });
  return team.toObject();
}

export async function getLeaderboard() {
  const [teams, activities] = await Promise.all([
    Team.find().lean(),
    Activity.find().lean(),
  ]);
  const totals = new Map<string, number>();
  for (const activity of activities) {
    const teamId = activity.team?.toString();
    if (!teamId) continue;
    totals.set(teamId, (totals.get(teamId) ?? 0) + (activity.points ?? 0));
  }

  return teams
    .map((team) => ({
      teamName: team.name,
      totalPoints: totals.get(team._id.toString()) ?? 0,
      rank: 0,
    }))
    .sort((left, right) => right.totalPoints - left.totalPoints || left.teamName.localeCompare(right.teamName))
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}

export async function suggestWorkouts(userEmail: string) {
  const user = await User.findOne({ email: userEmail }).lean();
  if (!user) throw httpError(404, 'User not found');

  const recentActivities = await Activity.find({ user: user._id })
    .sort({ occurredAt: -1 })
    .limit(5)
    .lean();
  const workouts = await Workout.find().lean();
  if (workouts.length === 0) return [];

  const recentType = recentActivities[0]?.type?.toLowerCase();
  const preferredFocus = [user.fitnessGoal?.toLowerCase(), recentType].find(Boolean);
  let workout = workouts.find((item) =>
    item.focus?.toLowerCase() === preferredFocus ||
    item.focus?.toLowerCase() === user.fitnessGoal?.toLowerCase()
  );
  workout ??= workouts.find((item) => item.focus?.toLowerCase() === recentType) ?? workouts[0];

  const reason = recentType
    ? `Recommended for ${recentType} activity and your ${user.fitnessGoal} goal`
    : `Recommended for your ${user.fitnessGoal} goal`;

  return [{ ...workout, reason }];
}

export { User };
