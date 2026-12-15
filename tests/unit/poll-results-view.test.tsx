import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PollResultsView } from "@/components/polls/PollResultsView";
import type {
  PollCountryTallyRecord,
  PollDetail,
  PollOptionWithTally,
} from "@/types/poll";

function makeClosedPoll(overrides: Partial<PollDetail> = {}): PollDetail {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "closed-test-poll",
    category_id: 2,
    category: {
      id: 2,
      slug: "technology",
      name: "Technology",
      description: null,
      sort_order: 2,
    },
    question: "Which open-source governance model works best?",
    description: null,
    poll_type: "single_choice",
    max_choices: 1,
    status: "closed",
    opens_at: "2026-11-01T00:00:00.000Z",
    closes_at: "2026-12-01T00:00:00.000Z",
    closed_at: "2026-12-01T00:00:05.000Z",
    total_ballots: 100,
    created_at: "2026-11-01T00:00:00.000Z",
    options: [],
    ...overrides,
  };
}

describe("PollResultsView", () => {
  it("handles 0 recorded ballots without NaN% or divide-by-zero", () => {
    const poll = makeClosedPoll({ total_ballots: 0 });
    const options: PollOptionWithTally[] = [
      {
        id: "opt-1",
        poll_id: poll.id,
        label: "Option One",
        position: 0,
        vote_count: 0,
      },
      {
        id: "opt-2",
        poll_id: poll.id,
        label: "Option Two",
        position: 1,
        vote_count: 0,
      },
    ];

    const { container } = render(
      <PollResultsView
        poll={poll}
        options={options}
        countryTallies={[]}
        hasUserVoted={false}
      />
    );

    expect(
      screen.getByText("This poll closed with 0 recorded ballots.")
    ).toBeInTheDocument();
    expect(container.textContent).not.toContain("NaN");
  });

  it("sorts single-choice tallies descending and breaks ties by ascending position", () => {
    const poll = makeClosedPoll({ total_ballots: 100 });
    const options: PollOptionWithTally[] = [
      {
        id: "opt-low",
        poll_id: poll.id,
        label: "Lowest Option",
        position: 0,
        vote_count: 10,
      },
      {
        id: "opt-tie-second",
        poll_id: poll.id,
        label: "Tie Second Position",
        position: 2,
        vote_count: 45,
      },
      {
        id: "opt-tie-first",
        poll_id: poll.id,
        label: "Tie First Position",
        position: 1,
        vote_count: 45,
      },
    ];

    render(
      <PollResultsView
        poll={poll}
        options={options}
        countryTallies={[]}
        hasUserVoted
      />
    );

    const bars = screen.getAllByRole("progressbar");
    expect(bars.map((bar) => bar.getAttribute("aria-label"))).toEqual([
      "Tie First Position",
      "Tie Second Position",
      "Lowest Option",
    ]);
    expect(bars[0]).toHaveAttribute("aria-valuenow", "45");
    expect(screen.getAllByText("45 (45.0%)")).toHaveLength(2);
    expect(screen.getByText("10 (10.0%)")).toBeInTheDocument();
    expect(screen.getByText("You participated in this poll")).toBeInTheDocument();
  });

  it("renders country breakdown with OTHER last and privacy/non-representativeness disclosures", () => {
    const poll = makeClosedPoll({ total_ballots: 60 });
    const options: PollOptionWithTally[] = [
      {
        id: "opt-1",
        poll_id: poll.id,
        label: "Option A",
        position: 0,
        vote_count: 60,
      },
    ];
    const countryTallies: PollCountryTallyRecord[] = [
      { poll_id: poll.id, country_code: "OTHER", ballot_count: 15 },
      { poll_id: poll.id, country_code: "DE", ballot_count: 15 },
      { poll_id: poll.id, country_code: "US", ballot_count: 30 },
    ];

    render(
      <PollResultsView
        poll={poll}
        options={options}
        countryTallies={countryTallies}
        hasUserVoted={false}
      />
    );

    const regionHeading = screen.getByText("Global Region Breakdown");
    const regionSection = regionHeading.closest("section");
    expect(regionSection).not.toBeNull();

    const listItems = Array.from(regionSection!.querySelectorAll("li"));
    expect(listItems).toHaveLength(3);
    expect(listItems[0]?.textContent).toContain("United States");
    expect(listItems[1]?.textContent).toContain("Germany");
    expect(listItems[2]?.textContent).toContain("Other / Unclassified regions");

    expect(
      screen.getByText(/countries with fewer than 10 ballots are grouped/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/not a statistically representative global survey/i)
    ).toBeInTheDocument();
  });
});
