// Premium checkout is intentionally unavailable until it is rebuilt on the server.
// The previous implementation took item names, quantities and prices straight from the
// request body, so it has been removed rather than left dormant behind a flag: a checkout
// may only be created from server-side prices bound to the signed-in caller, and Premium
// access is granted only by the verified payment webhook (wixPaymentsWebhook).
// Existing Premium access (User.has_premium) is not affected.
Deno.serve(async () => {
  return Response.json(
    {
      error: "checkout_unavailable",
      message: "Premium purchases are temporarily unavailable. Existing Premium access is not affected.",
    },
    { status: 503 }
  );
});