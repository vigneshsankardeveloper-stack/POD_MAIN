import path from "path";

// The project folder, both when running the .ts files directly and from the compiled dist/ folder.
const parent = path.join(__dirname, "..");
export const ROOT = path.basename(parent) === "dist" ? path.dirname(parent) : parent;
