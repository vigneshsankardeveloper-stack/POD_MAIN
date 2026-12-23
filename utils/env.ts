// A setting from .env that the code cannot work without.
export const requiredEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing in .env`);
  return value;
};
