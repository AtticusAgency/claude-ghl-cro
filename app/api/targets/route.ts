import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";

const FILE = path.join(process.cwd(), "data", "targets.json");

async function read() {
  try {
    const raw = await fs.readFile(FILE, "utf-8");
    const parsed = JSON.parse(raw);
    return {
      monthly: Number(parsed.monthly) || 50000,
      quarterly: Number(parsed.quarterly) || 150000,
      dealSize: Number(parsed.dealSize) || 12000,
    };
  } catch {
    return { monthly: 50000, quarterly: 150000, dealSize: 12000 };
  }
}

export async function GET() {
  return NextResponse.json(await read());
}

export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const current = await read();
    const next = {
      monthly: Number(body.monthly ?? current.monthly),
      quarterly: Number(body.quarterly ?? current.quarterly),
      dealSize: Number(body.dealSize ?? current.dealSize),
    };
    if (!Number.isFinite(next.monthly) || !Number.isFinite(next.quarterly) || !Number.isFinite(next.dealSize)) {
      return NextResponse.json({ error: "invalid numbers" }, { status: 400 });
    }
    await fs.mkdir(path.dirname(FILE), { recursive: true });
    await fs.writeFile(FILE, JSON.stringify(next, null, 2));
    return NextResponse.json(next);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
