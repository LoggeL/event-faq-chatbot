import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { EventConfig, EventDynamicData } from "../types.js";

export interface DynamicDataAdapter {
  load(event: EventConfig): EventDynamicData;
}

export class JsonDynamicDataAdapter implements DynamicDataAdapter {
  constructor(private readonly appRoot: string) {}

  load(event: EventConfig): EventDynamicData {
    const path = resolve(this.appRoot, event.dynamicDataFile);
    try {
      return JSON.parse(readFileSync(path, "utf8")) as EventDynamicData;
    } catch (error) {
      throw new Error(`Unable to load dynamic event data ${event.dynamicDataFile}`, {
        cause: error,
      });
    }
  }
}
