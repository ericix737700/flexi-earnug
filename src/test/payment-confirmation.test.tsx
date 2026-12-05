import { act, renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { usePaymentConfirmation } from "@/hooks/usePaymentConfirmation";

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  from: () => ({ select: () => ({ eq: () => ({ single: read }) }) }),
} }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
  const confirmed = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const hook = renderHook(() => usePaymentConfirmation(confirmed), { wrapper });
  act(() => hook.result.current.watch("test-deposit"));
  return { ...hook, client, confirmed };
}

describe("collection confirmation rules", () => {
  it("keeps a payment pending until the deposit is approved", async () => {
    read.mockResolvedValue({ data: { status: "pending", rejection_reason: null }, error: null });
    const { result, client, confirmed } = setup();
    await waitFor(() => expect(read).toHaveBeenCalled());
    expect(result.current.waiting).toBe(true);
    expect(confirmed).not.toHaveBeenCalled();
    read.mockResolvedValue({ data: { status: "approved", rejection_reason: null }, error: null });
    await act(async () => { await client.invalidateQueries({ queryKey: ["payment-confirmation"] }); });
    await waitFor(() => expect(confirmed).toHaveBeenCalledTimes(1));
    expect(result.current.waiting).toBe(false);
  });

  it("stops waiting and reports insufficient funds without announcing success", async () => {
    read.mockResolvedValue({ data: { status: "rejected", rejection_reason: "Insufficient funds" }, error: null });
    const { result, confirmed } = setup();
    await waitFor(() => expect(result.current.failure).toContain("Insufficient funds"));
    expect(result.current.waiting).toBe(false);
    expect(confirmed).not.toHaveBeenCalled();
  });

  it("hiding the waiting screen does not cancel or reclassify a pending payment", async () => {
    read.mockResolvedValue({ data: { status: "pending", rejection_reason: null }, error: null });
    const { result, confirmed } = setup();
    act(() => result.current.dismiss());
    expect(result.current.showWaiting).toBe(false);
    expect(result.current.waiting).toBe(true);
    expect(result.current.failure).toBe("");
    expect(confirmed).not.toHaveBeenCalled();
  });
});