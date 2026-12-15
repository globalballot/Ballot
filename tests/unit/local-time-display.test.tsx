import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LocalTimeDisplay } from "@/components/ui/LocalTimeDisplay";

describe("LocalTimeDisplay", () => {
  it("renders valid UTC ISO timestamps without throwing RangeError", () => {
    const futureIso = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

    render(
      <LocalTimeDisplay utcIso={futureIso} label="Closes" showCountdown />
    );

    const timeElement = screen.getByText((_, node) => node?.tagName === "TIME");
    expect(timeElement).toHaveAttribute("datetime", futureIso);
    expect(screen.getByText(/Closes:/)).toBeInTheDocument();
    expect(screen.getByText(/remaining/i)).toBeInTheDocument();
  });

  it("renders without countdown badge when showCountdown is false", () => {
    const iso = "2027-01-15T18:00:00.000Z";

    render(<LocalTimeDisplay utcIso={iso} label="Closed" />);

    const timeElement = screen.getByText((_, node) => node?.tagName === "TIME");
    expect(timeElement).toHaveAttribute("datetime", iso);
    expect(screen.queryByText(/remaining/i)).not.toBeInTheDocument();
  });

  it("handles invalid date strings gracefully without throwing", () => {
    render(<LocalTimeDisplay utcIso="not-a-valid-date" label="Closes" />);

    expect(screen.getByText("Closes: Invalid date")).toBeInTheDocument();
  });
});
