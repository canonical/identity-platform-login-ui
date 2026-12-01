import { NextPage } from "next";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  UiNode,
  UiNodeInputAttributes,
  UiNodeMeta,
  UpdateVerificationFlowBody,
  UpdateVerificationFlowWithCodeMethod,
  VerificationFlow,
} from "@ory/client";
import { useRouter } from "next/router";
import { handleFlowError } from "../util/handleFlowError";
import { kratos } from "../api/kratos";
import { Flow } from "../components/Flow";
import PageLayout from "../components/PageLayout";
import { Spinner, Notification } from "@canonical/react-components";
import { AxiosError } from "axios";
import { setFlowIDQueryParam } from "../util/flowHelper";
import { EmailVerificationPrompt } from "../components/EmailVerificationPrompt";
import {
  isResendVerificationCode,
  isVerificationCodeInput,
} from "../util/constants";
import CountDownText from "../components/CountDownText";
import { redirectTo } from "../util/redirectTo";

const Verification: NextPage = () => {
  const [flow, setFlow] = useState<VerificationFlow>();
  const router = useRouter();
  const {
    return_to: returnTo,
    flow: flowId,
    code: verificationCode,
    email: queryEmail,
  } = router.query;

  const RESEND_CODE_TIMEOUT = 90; // seconds

  const [resendDisabled, setResendDisabled] = useState<boolean>(false);
  const resendTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearResendTimer = () => {
    if (resendTimer.current !== null) {
      clearTimeout(resendTimer.current);
      resendTimer.current = null;
    }
  };

  // Do not leave the timer pending after the page unmounts.
  useEffect(() => clearResendTimer, []);

  const disableButtonWithTimeout = () => {
    setResendDisabled(true);

    // Restart the countdown if a timer is already running.
    clearResendTimer();
    resendTimer.current = setTimeout(() => {
      setResendDisabled(false);
      resendTimer.current = null;
    }, RESEND_CODE_TIMEOUT * 1000);
  };

  const handleSentEmailState = (flowData: VerificationFlow) => {
    if (
      flowData.state === "sent_email" &&
      flowData.ui.messages?.find((msg) => msg.type === "error") === undefined
    ) {
      // Check if email is sent and there is no error message
      // If no error message, add success message and disable resend button for RESEND_CODE_TIMEOUT seconds
      const codeUiNode = flowData.ui.nodes.find(
        isVerificationCodeInput,
      ) as UiNode;
      if (codeUiNode) {
        codeUiNode.meta = {
          ...codeUiNode.meta,
          label: {
            ...codeUiNode.meta.label,
            context: {
              ...codeUiNode.meta.label?.context,
              afterComponent: (
                <CountDownText
                  initialSeconds={RESEND_CODE_TIMEOUT}
                  wrapperText="Code sent. You can request again in "
                  key={new Date().toISOString()}
                />
              ),
            },
          },
        } as UiNodeMeta;
      }
      // Disable resend button for RESEND_CODE_TIMEOUT seconds
      disableButtonWithTimeout();
    }
  };

  const redirectToErrorPage = () => {
    const idParam = flowId ? `?id=${flowId.toString()}` : "";
    window.location.href = `./error${idParam}`;
  };

  useEffect(() => {
    if (!router.isReady || flow) {
      return;
    }

    if (flowId) {
      kratos
        .getVerificationFlow({ id: String(flowId) })
        .then(({ data }) => {
          if (verificationCode) {
            const codeUiNode = data.ui.nodes.find(isVerificationCodeInput);
            if (codeUiNode) {
              (codeUiNode.attributes as UiNodeInputAttributes).value =
                String(verificationCode);
            }
          }

          handleSentEmailState(data);
          setFlowIDQueryParam(String(data.id));
          setFlow(data);
        })
        .catch(handleFlowError("verification", setFlow))
        .catch(redirectToErrorPage);

      return;
    }

    kratos
      .createBrowserVerificationFlow({
        returnTo: returnTo ? String(returnTo) : undefined,
      })
      .then(({ data }) => {
        if (queryEmail && data.state === "choose_method") {
          const csrfNode = data.ui.nodes.find(
            (node) =>
              (node.attributes as UiNodeInputAttributes).name === "csrf_token",
          );
          const csrfToken = csrfNode
            ? ((csrfNode.attributes as UiNodeInputAttributes).value as string)
            : "";

          kratos
            .updateVerificationFlow({
              flow: data.id,
              updateVerificationFlowBody: {
                email: String(queryEmail),
                method: "code",
                csrf_token: csrfToken,
              },
            })
            .then((updateRes) => {
              handleSentEmailState(updateRes.data);
              setFlow(updateRes.data);
              setFlowIDQueryParam(String(updateRes.data.id));

              // Clean up the URL
              const restQuery = { ...router.query };
              delete restQuery.email;
              void router.replace(
                {
                  pathname: router.pathname,
                  query: restQuery,
                },
                undefined,
                { shallow: true },
              );
            })
            .catch(() => {
              setFlow(data);
              setFlowIDQueryParam(String(data.id));
            });
        } else {
          setFlow(data);
          setFlowIDQueryParam(String(data.id));
        }
      })
      .catch(handleFlowError("verification", setFlow))
      .catch(redirectToErrorPage);
  }, [flowId, router, returnTo, queryEmail, flow, redirectToErrorPage]);

  const handleSubmit = useCallback(
    (values: UpdateVerificationFlowBody) => {
      return kratos
        .updateVerificationFlow({
          flow: String(flow?.id),
          updateVerificationFlowBody: {
            ...(values as UpdateVerificationFlowWithCodeMethod),
            method: "code",
          },
        })
        .then(({ data }) => {
          if (data.state === "passed_challenge") {
            if (flow?.return_to) {
              redirectTo(flow.return_to, router, false);
              return;
            } else {
              const timer = setTimeout(() => {
                clearTimeout(timer);
                redirectTo(`/ui/manage_details`, router, false);
              }, 3000);
            }
          }
          if ("continue_with" in data) {
            const continue_with: {
              action: string;
              redirect_browser_to: string;
            }[] = (
              data as {
                continue_with: Array<{
                  action: string;
                  redirect_browser_to: string;
                }>;
              }
            ).continue_with;
            if (continue_with[0].action === "redirect_browser_to") {
              window.location.href = continue_with[0].redirect_browser_to;
            }
            return;
          }

          handleSentEmailState(data);
          if (data.ui.messages?.find((msg) => msg.type === "error")) {
            const codeUiNode = data.ui.nodes.find(
              isVerificationCodeInput,
            ) as UiNode;
            data.ui.messages?.forEach((message) => {
              if (message.type === "error") {
                codeUiNode?.messages.push({
                  id: message.id,
                  type: "error",
                  text: "Verification code incorrect. Check your email or resend the code.",
                });
              }
            });
          }
          setFlow(data);
        })
        .catch(handleFlowError("verification", setFlow))
        .catch((err: AxiosError<VerificationFlow>) => {
          if (err.response?.status === 400) {
            setFlow(err.response.data);
            return;
          }
          return Promise.reject(err);
        });
    },
    [flow, router],
  );

  const userEmail = useMemo(() => {
    if (!flow) {
      return "";
    }
    const emailNode = flow.ui.nodes.find(
      (node) => (node.attributes as UiNodeInputAttributes).name === "email",
    );

    return emailNode
      ? ((emailNode.attributes as UiNodeInputAttributes).value as string)
      : "";
  }, [flow]);

  const lookupFlow = useMemo(() => {
    if (!flow) {
      return flow;
    }
    return {
      ...flow,
      ui: {
        ...flow.ui,
        nodes: flow.ui.nodes.map((node) => {
          if (
            node.group === "code" &&
            node.type === "input" &&
            (node.attributes as UiNodeInputAttributes).name === "code"
          ) {
            if (node.meta.label) {
              node.meta.label.context = {
                ...node.meta.label.context,
                beforeComponent: <EmailVerificationPrompt email={userEmail} />,
              };
            }
          }
          if (isResendVerificationCode(node)) {
            node.meta.label.context = {
              ...node.meta.label.context,
              appearance: "link",
            };
            (node.attributes as UiNodeInputAttributes).disabled =
              resendDisabled;
          }
          return node;
        }),
      },
    };
  }, [flow, resendDisabled, userEmail]);

  if (!flow) {
    return <Spinner />;
  }

  if (flow.state === "passed_challenge") {
    return (
      <PageLayout title="Account setup complete">
        <Notification severity="positive" inline>
          Email verification successful
        </Notification>
        <Spinner
          text={`You will be redirected to ${
            flow.return_to ? flow.return_to.split("?")[0] : `./manage_details`
          }`}
        />
      </PageLayout>
    );
  }

  return (
    <PageLayout title="Check your email">
      <Flow onSubmit={handleSubmit} flow={lookupFlow} />
    </PageLayout>
  );
};

export default Verification;
