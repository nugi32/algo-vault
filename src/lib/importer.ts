import { readWorkbook } from "./xlsx";
import { parseMt5, type Report } from "./mt5";

export async function importFile(f: File): Promise<Report> {
  if (!/\.xlsx?m?$/i.test(f.name) || /\.xls$/i.test(f.name)) throw new Error("Unsupported file type. Use an .xlsx report.");
  return parseMt5(readWorkbook(new Uint8Array(await f.arrayBuffer())), f.name);
}
