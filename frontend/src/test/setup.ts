import "@testing-library/jest-dom/vitest";

// jsdom does not implement scrolling; components call it to follow new messages.
if (!Element.prototype.scrollTo) {
  Element.prototype.scrollTo = function scrollTo() {};
}
