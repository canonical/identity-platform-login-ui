import React, { useCallback, useMemo, useState } from "react";
import { Button } from "@canonical/react-components";
import PageLayout from "./PageLayout";
import Password from "./Password";
import {
  ContinueWith,
  ContinueWithVerificationUi,
  RegistrationFlow,
  UiNode,
  UiNodeInputAttributes,
  UpdateRegistrationFlowBody,
} from "@ory/client";
import { AxiosError } from "axios";
import { kratos } from "../api/kratos";
import {
  getRedirectLabel,
  redirectTo,
  useLabelledRedirect,
} from "../util/redirectTo";
import { useRouter } from "next/router";
import {
  capitalize,
  getInPlaceErrorMessage,
  handleFlowError,
  isKratosError,
} from "../util/handleFlowError";
import { FlowBackButton } from "./NavigationButtons";
import { RedirectingNotice } from "./RedirectingNotice";

interface RegisterPasswordProps {
  flow: RegistrationFlow | undefined;
  setFlow: React.Dispatch<React.SetStateAction<RegistrationFlow | undefined>>;
}

export const RegisterPassword = ({ flow, setFlow }: RegisterPasswordProps) => {
  const [password, setPassword] = useState("");
  const [isPassValid, setPassValid] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [flowError, setFlowError] = useState<string | null>(null);
  const router = useRouter();
  // Set while the browser is being sent to a company sign-in.
  const [redirectLabel, redirectWithLabel] = useLabelledRedirect();

  const CSRFToken = useMemo(() => {
    if (!flow) return "";
    const csrfNode = flow?.ui.nodes.find(
      (node: UiNode) =>
        (node.attributes as UiNodeInputAttributes).name === "csrf_token",
    );
    return csrfNode
      ? ((csrfNode.attributes as UiNodeInputAttributes).value as string)
      : "";
  }, [flow]);

  const onSubmit = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      if (!flow) return;
      e.preventDefault();
      setIsSubmitting(true);
      setFlowError(null);
      const emailNode: UiNode = flow?.ui.nodes.find(
        (node: UiNode) =>
          (node.attributes as UiNodeInputAttributes).name === "traits.email",
      ) as UiNode;
      const email = emailNode
        ? ((emailNode.attributes as UiNodeInputAttributes).value as string)
        : "";
      const values: UpdateRegistrationFlowBody = {
        method: "password",
        password: password,
        csrf_token: CSRFToken,
        traits: {
          email: email,
        },
      };
      kratos
        .updateRegistrationFlow({
          flow: flow.id,
          updateRegistrationFlowBody: values,
        })
        .then((response) => {
          const result = response.data;
          if (result.continue_with && Array.isArray(result.continue_with)) {
            const verificationAction: ContinueWith | undefined =
              result.continue_with.find(
                (item) => item.action === "show_verification_ui",
              );

            if (verificationAction) {
              const url =
                (verificationAction as ContinueWithVerificationUi).flow.url ??
                "";
              redirectTo(url, router);
              return;
            }

            // fallback to redirect_browser_to
            const redirectAction: ContinueWith | undefined =
              result.continue_with.find(
                (item) => item.action === "redirect_browser_to",
              );

            if (redirectAction) {
              // The address belongs to a company sign-in: go there.
              const label = getRedirectLabel(result);
              if (label) {
                redirectWithLabel(redirectAction.redirect_browser_to, label);
                return;
              }
              redirectTo(redirectAction.redirect_browser_to, router);
              return;
            }
          }
        })
        .catch(handleFlowError("registration", setFlow))
        .catch((error: AxiosError<RegistrationFlow>) => {
          // Handle errors, e.g., display error messages
          console.error("Error submitting registration flow:", error);
          if (
            error.response?.status === 400 &&
            !isKratosError(error.response.data)
          ) {
            setFlow(error.response.data);
            return;
          }
          const message = getInPlaceErrorMessage(error.response?.data);
          if (message) {
            setFlowError(message);
            return;
          }
          // A Kratos error handleFlowError does not know how to recover from
          if (isKratosError(error.response?.data)) {
            window.location.href = `./error?id=${flow.id}`;
            return;
          }
          return Promise.reject(error);
        })
        .catch((err: AxiosError<string>) => {
          console.error("Error after handling flow error:", err);
          setFlowError(
            capitalize(err.response?.data) ||
              "An unexpected error occurred. Please try again.",
          );
        })
        .finally(() => {
          setIsSubmitting(false);
        });
    },
    [password, CSRFToken, flow, router, redirectWithLabel, setFlow],
  );

  if (redirectLabel) {
    return (
      <PageLayout title="Create a password">
        <RedirectingNotice label={redirectLabel} />
      </PageLayout>
    );
  }

  return (
    <PageLayout title="Create a password">
      <form onSubmit={onSubmit}>
        <input type="hidden" name="csrf_token" value={CSRFToken} />
        <Password
          checks={["lowercase", "uppercase", "number", "length"]}
          password={password}
          setPassword={setPassword}
          isValid={isPassValid}
          setValid={setPassValid}
        />
        {flowError && (
          <div className="p-form-validation is-error">
            <p className="p-form-validation__message">{flowError}</p>
          </div>
        )}
        <FlowBackButton setFlow={setFlow} />
        <Button
          type="submit"
          appearance="positive"
          disabled={!isPassValid || isSubmitting}
          className="u-no-margin--bottom"
        >
          Next
        </Button>
      </form>
    </PageLayout>
  );
};
