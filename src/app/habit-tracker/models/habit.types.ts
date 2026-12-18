export type HabitType = 'boolean' | 'target';

export interface Habit {
  id: string;
  user_id: string;
  habit_name: string;
  description: string | null;
  habit_type: HabitType;
  default_target_value: number | null;
  unit: string | null;
  weekly_goal_days: number;
  color: string;
  is_active: boolean;
  created_at: string;
  created_by: string;
  modified_at: string;
  modified_by: string;
}

export interface HabitSchedule {
  id: string;
  habit_id: string;
  user_id: string;
  schedule_date: string;
  target_value: number | null;
  logged_value: number;
  is_completed: boolean;
  completed_at: string | null;
  notes: string | null;
  created_at: string;
  created_by: string;
  modified_at: string;
  modified_by: string;
  habit?: Habit | null;
  habits?: Habit | null;
}

export const HABIT_COLOR_OPTIONS: readonly { label: string; value: string }[] = [
  { label: 'Violet', value: '#7c3aed' },
  { label: 'Emerald', value: '#10b981' },
  { label: 'Cyan', value: '#06b6d4' },
  { label: 'Amber', value: '#f59e0b' },
  { label: 'Rose', value: '#ec4899' },
  { label: 'Indigo', value: '#6366f1' },
];

export const HABIT_UNIT_PRESETS: readonly string[] = [
  'steps',
  'mins',
  'L',
  'pages',
  'reps',
  'km',
  'hrs',
];

export function formatLocalDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalDate(dt);
}
