import { describe, expect, test } from "bun:test"
import { isPointInsidePolygon } from "@tscircuit/math-utils"
import { getClosestPointOnPrimitive } from "../lib/geometry"
import {
  simplifyPolygonEdges,
  simplifyPolygonSetEdges,
} from "../lib/simplify-polygon-edges"

const getPolygonArea = (points: Array<{ x: number; y: number }>): number => {
  let twiceArea = 0
  for (let index = 0; index < points.length; index++) {
    const point = points[index]!
    const next = points[(index + 1) % points.length]!
    twiceArea += point.x * next.y - next.x * point.y
  }
  return Math.abs(twiceArea / 2)
}

const getEdges = (points: Array<{ x: number; y: number }>) =>
  points.map((start, index) => ({
    start,
    end: points[(index + 1) % points.length]!,
    key: [
      `${start.x},${start.y}`,
      `${points[(index + 1) % points.length]!.x},${points[(index + 1) % points.length]!.y}`,
    ]
      .sort()
      .join("|"),
  }))

describe("simplifyPolygonEdges", () => {
  test("smooths grid stair steps while preserving polygon orientation", () => {
    const stairStepPolygon = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 3, y: 3 },
      { x: 0, y: 3 },
    ]

    const simplified = simplifyPolygonEdges(stairStepPolygon, 1)
    const containsSmoothedDiagonal = simplified.some((point, index) => {
      const next = simplified[(index + 1) % simplified.length]!
      return point.x !== next.x && point.y !== next.y
    })

    expect(simplified.length).toBeLessThan(stairStepPolygon.length)
    expect(containsSmoothedDiagonal).toBe(true)
    expect(simplified).toContainEqual({ x: 0, y: 0 })
    expect(simplified).toContainEqual({ x: 0, y: 3 })
  })

  test("leaves the polygon unchanged when simplification is disabled", () => {
    const polygon = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 2 },
      { x: 0, y: 2 },
    ]

    expect(simplifyPolygonEdges(polygon, 0)).toEqual(polygon)
  })

  test("falls back when the tolerance would collapse a small polygon", () => {
    const polygon = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ]

    expect(simplifyPolygonEdges(polygon, 10)).toEqual(polygon)
  })

  test("keeps adjacent smoothed grid regions watertight", () => {
    const leftRegion = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 3 },
      { x: 3, y: 3 },
      { x: 3, y: 4 },
      { x: 0, y: 4 },
    ]
    const rightRegion = [
      { x: 2, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 4 },
      { x: 3, y: 4 },
      { x: 3, y: 3 },
      { x: 2, y: 3 },
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 3, y: 1 },
      { x: 2, y: 1 },
    ]

    const [left, right] = simplifyPolygonSetEdges([leftRegion, rightRegion], 1)
    const rightEdgeKeys = new Set(getEdges(right!).map((edge) => edge.key))
    const sharedEdges = getEdges(left!).filter((edge) =>
      rightEdgeKeys.has(edge.key),
    )

    expect(sharedEdges.length).toBeGreaterThan(0)
    expect(
      sharedEdges.some(
        ({ start, end }) => start.x !== end.x && start.y !== end.y,
      ),
    ).toBe(true)
    expect(getPolygonArea(left!) + getPolygonArea(right!)).toBe(16)
  })

  test("prevents simplified standalone polygons from overlapping nearby polygons", () => {
    const stairPolygon = [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 3 },
      { x: 1, y: 3 },
      { x: 1, y: 4 },
      { x: 0, y: 4 },
    ]
    const nearbySquare = [
      { x: 2.2, y: 2.2 },
      { x: 4, y: 2.2 },
      { x: 4, y: 4 },
      { x: 2.2, y: 4 },
    ]

    const [simplifiedStair, simplifiedSquare] = simplifyPolygonSetEdges(
      [stairPolygon, nearbySquare],
      1,
    )

    expect(isPointInsidePolygon({ x: 2.2, y: 2.2 }, simplifiedStair!)).toBe(
      false,
    )
    expect(simplifiedStair).toEqual(stairPolygon)
    expect(simplifiedSquare).toEqual(nearbySquare)
  })

  test("reverts an overlapping outer arc while keeping shared boundaries smooth", () => {
    const leftRegion = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 3 },
      { x: 3, y: 3 },
      { x: 3, y: 4 },
      { x: 0, y: 4 },
    ]
    // Shares a staircase boundary with leftRegion and has an exposed staircase
    // on the right that would cross into blockerSquare if simplified.
    const middleRegion = [
      { x: 2, y: 0 },
      { x: 7, y: 0 },
      { x: 7, y: 1 },
      { x: 6, y: 1 },
      { x: 6, y: 2 },
      { x: 5, y: 2 },
      { x: 5, y: 3 },
      { x: 4, y: 3 },
      { x: 4, y: 4 },
      { x: 3, y: 4 },
      { x: 3, y: 3 },
      { x: 2, y: 3 },
      { x: 2, y: 2 },
      { x: 3, y: 2 },
      { x: 3, y: 1 },
      { x: 2, y: 1 },
    ]
    const blockerSquare = [
      { x: 5.2, y: 2.2 },
      { x: 7, y: 2.2 },
      { x: 7, y: 4 },
      { x: 5.2, y: 4 },
    ]

    const [left, middle, blocker] = simplifyPolygonSetEdges(
      [leftRegion, middleRegion, blockerSquare],
      1,
    )

    // Exposed right staircase must not cross into blockerSquare
    expect(isPointInsidePolygon({ x: 5.2, y: 2.2 }, middle!)).toBe(false)
    expect(blocker).toEqual(blockerSquare)

    // Shared boundary between left and middle remains smoothed and watertight
    const middleEdgeKeys = new Set(getEdges(middle!).map((edge) => edge.key))
    const sharedEdges = getEdges(left!).filter((edge) =>
      middleEdgeKeys.has(edge.key),
    )
    expect(
      sharedEdges.some(
        ({ start, end }) => start.x !== end.x && start.y !== end.y,
      ),
    ).toBe(true)
  })

  test("leaves polygons unchanged for NaN or zero tolerance without splitting T-junctions", () => {
    const leftBox = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 4 },
      { x: 0, y: 4 },
    ]
    const rightTopBox = [
      { x: 2, y: 2 },
      { x: 4, y: 2 },
      { x: 4, y: 4 },
      { x: 2, y: 4 },
    ]

    expect(simplifyPolygonEdges(leftBox, Number.NaN)).toEqual(leftBox)
    expect(simplifyPolygonSetEdges([leftBox, rightTopBox], 0)).toEqual([
      leftBox,
      rightTopBox,
    ])
    expect(simplifyPolygonSetEdges([leftBox, rightTopBox], Number.NaN)).toEqual(
      [leftBox, rightTopBox],
    )
  })

  test("getClosestPointOnPrimitive handles empty polygon primitives without returning undefined", () => {
    const queryPoint = { x: 1, y: 2 }
    const closest = getClosestPointOnPrimitive(
      {
        kind: "polygon",
        netIndex: 0,
        layers: ["top"],
        points: [],
      },
      queryPoint,
    )
    expect(closest).toEqual(queryPoint)
  })
})
