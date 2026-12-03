import { createInitialState } from "../sim/state";
import { DAY_START_HOUR } from "./daylight";
import { homeOf, workplaceOf, villagerPosition } from "./positions";

describe("villager positions", () => {
  const s = createInitialState();
  const farmer = s.villagers.find((v) => v.name === "István")!;
  const idle = s.villagers.find((v) => v.name === "Zsófia")!;

  it("home is the family house", () => {
    const house = s.buildings.find(
      (b) => b.kind === "house" && b.familyId === farmer.familyId,
    )!;
    expect(homeOf(s, farmer)).toEqual([house.x + 0.5, house.y + 0.5]);
  });

  it("a farmer works at a field", () => {
    const [x, y] = workplaceOf(s, farmer);
    const field = s.buildings.find(
      (b) =>
        b.kind === "field" &&
        x >= b.x &&
        x <= b.x + b.w &&
        y >= b.y &&
        y <= b.y + b.h,
    );
    expect(field).toBeDefined();
  });

  it("idle villagers stay home", () => {
    expect(workplaceOf(s, idle)).toEqual(homeOf(s, idle));
  });

  it("walks from home in the morning to work at midday and back at night", () => {
    expect(villagerPosition(s, farmer, 0)).toEqual(homeOf(s, farmer));
    expect(villagerPosition(s, farmer, 0.3)).toEqual(workplaceOf(s, farmer));
    expect(villagerPosition(s, farmer, 1)).toEqual(homeOf(s, farmer));
  });

  it("works while the sun is up and is home for the night", () => {
    const at = (hour: number) =>
      villagerPosition(s, farmer, ((hour - DAY_START_HOUR + 24) % 24) / 24);
    expect(at(10)).toEqual(workplaceOf(s, farmer));
    expect(at(16)).toEqual(workplaceOf(s, farmer));
    expect(at(22)).toEqual(homeOf(s, farmer));
    expect(at(2)).toEqual(homeOf(s, farmer));
  });
});
