import type { NextPage } from "next";
import React, { useEffect, useState } from "react";
import PageLayout from "../components/PageLayout";
import { Button } from "@canonical/react-components";
import { useRouter } from "next/router";
import { kratos } from "../api/kratos";
import { handleFlowError } from "../util/handleFlowError";
import { LoginFlow } from "@ory/client";

const BackupCodesRegenerate: NextPage = () => {
  const [flow, setFlow] = useState<LoginFlow>();
  const [isFlowSettled, setIsFlowSettled] = useState(false);

  const router = useRouter();
  const { flow: flowId } = router.query;

  useEffect(() => {
    // If the router is not ready yet, or we already have a flow, do nothing.
    if (!router.isReady || flow) {
      return;
    }

    if (flowId) {
      kratos
        .getLoginFlow({ id: String(flowId) })
        .then((res) => setFlow(res.data))
        .catch(handleFlowError("login", setFlow))
        .finally(() => setIsFlowSettled(true));
      return;
    }
  }, [flowId, router, router.isReady, flow]);

  // Only trust the return_to of the Kratos flow, which Kratos checks against
  // its allowed URLs. Keep the buttons disabled until the flow is fetched, so
  // a quick click does not lose the login challenge.
  const returnTo = flow?.return_to;
  const isReady = router.isReady && (!flowId || isFlowSettled);
  const signInUrl = returnTo ?? "./login";
  const setupUrl = returnTo
    ? `./setup_backup_codes?return_to=${encodeURIComponent(returnTo)}`
    : "./setup_backup_codes";

  return (
    <PageLayout title="Backup code sign in successful">
      <p className="u-text--muted">
        You&apos;ve just used a backup code. Would you like to generate new ones
        to ensure you have a full set?
      </p>
      <p className="u-text--muted">
        Generating new codes will invalidate all previous codes.
      </p>
      <div>
        <Button
          disabled={!isReady}
          onClick={() => (window.location.href = setupUrl)}
        >
          Generate new codes
        </Button>
        <Button
          disabled={!isReady}
          onClick={() => (window.location.href = signInUrl)}
          appearance="link"
        >
          I don&apos;t need new codes, sign in
        </Button>
      </div>
    </PageLayout>
  );
};

export default BackupCodesRegenerate;
