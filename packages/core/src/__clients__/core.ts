import { ZeroXKeySDKClientBase } from "../__generated__/sdk-client-base";
import {
  type TDeleteSubOrganizationResponse,
  type Session,
  type TStampLoginResponse,
  type v1Attestation,
  type v1SignRawPayloadResult,
  type v1User,
  type ProxyTGetWalletKitConfigResponse,
  type v1WalletAccountParams,
  type v1PrivateKey,
  type WalletAuthResult,
  type BaseAuthResult,
  type PasskeyAuthResult,
  type v1CreatePolicyIntentV3,
  type v1BootProof,
  type TEthSendTransactionBody,
  type TSolSendTransactionBody,
  type TTronSendTransactionBody,
  type TGetSendTransactionStatusResponse,
  type ProxyTSignupResponse,
  type TGetWalletsResponse,
  type TGetUserResponse,
  type v1ClientSignature,
  ZeroXKeyError,
  ZeroXKeyErrorCodes,
  AuthAction,
} from "@0xkey-io/sdk-types";
import {
  DEFAULT_SESSION_EXPIRATION_IN_SECONDS,
  SignIntent,
  StamperType,
  OtpType,
  OtpTypeToFilterTypeMap,
  Chain,
  FilterType,
  WalletSource,
  Curve,
  SessionKey,
  type ExportBundle,
  type ZeroXKeySDKClientConfig,
  type WalletAccount,
  type Wallet,
  type EmbeddedWallet,
  type ConnectedWallet,
  type StorageBase,
  type TStamper,
  type EmbeddedWalletAccount,
  type ConnectedWalletAccount,
  type WalletManagerBase,
  type WalletProvider,
  type ConnectedEthereumWalletAccount,
  type ConnectedSolanaWalletAccount,
  type CreatePasskeyParams,
  type CreatePasskeyResult,
  type LogoutParams,
  type LoginWithPasskeyParams,
  type SignUpWithPasskeyParams,
  type SwitchWalletAccountChainParams,
  type LoginWithWalletParams,
  type SignUpWithWalletParams,
  type LoginOrSignupWithWalletParams,
  type InitOtpParams,
  type InitOtpResult,
  type VerifyOtpParams,
  type VerifyOtpResult,
  type LoginWithOtpParams,
  type SignUpWithOtpParams,
  type CompleteOtpParams,
  type CompleteOauthParams,
  type LoginWithOauthParams,
  type SignUpWithOauthParams,
  type FetchWalletsParams,
  type FetchWalletAccountsParams,
  type FetchPrivateKeysParams,
  type SignMessageParams,
  type SignTransactionParams,
  type SignAndSendTransactionParams,
  type EthSendErc20TransferParams,
  type EthSendTransactionParams,
  type SolSendTransactionParams,
  type TronSendTransactionParams,
  type FetchUserParams,
  type FetchOrCreateP256ApiKeyUserParams,
  type FetchOrCreatePoliciesParams,
  type FetchOrCreatePoliciesResult,
  type UpdateUserEmailParams,
  type RemoveUserEmailParams,
  type UpdateUserPhoneNumberParams,
  type RemoveUserPhoneNumberParams,
  type UpdateUserNameParams,
  type AddOauthProviderParams,
  type RemoveOauthProvidersParams,
  type AddPasskeyParams,
  type RemovePasskeyParams,
  type CreateWalletParams,
  type CreateWalletAccountsParams,
  type ExportWalletParams,
  type ExportPrivateKeyParams,
  type ExportWalletAccountParams,
  type ImportWalletParams,
  type ImportPrivateKeyParams,
  type DeleteSubOrganizationParams,
  type StoreSessionParams,
  type ClearSessionParams,
  type RefreshSessionParams,
  type GetSessionParams,
  type SetActiveSessionParams,
  type CreateApiKeyPairParams,
  type FetchBootProofForAppProofParams,
  type CreateHttpClientParams,
  type OverrideAttestedStamperParams,
  type BuildWalletLoginRequestResult,
  type BuildWalletLoginRequestParams,
  type VerifyAppProofsParams,
  type PollTransactionStatusParams,
  type FetchLatestBootProofParams,
  type VerifyLatestBootProofParams,
} from "../__types__";
import {
  buildSignUpBody,
  generateWalletAccountsFromAddressFormat,
  getEncodedMessage,
  getHashFunction,
  getEncodingType,
  isReactNative,
  isWalletAccountArray,
  isWeb,
  toExternalTimestamp,
  splitSignature,
  getPublicKeyFromStampHeader,
  broadcastTransaction,
  googleISS,
  withZeroXKeyErrorHandling,
  findWalletProviderFromAddress,
  isEthereumProvider,
  isSolanaProvider,
  getAuthenticatorAddresses,
  getCurveTypeFromProvider,
  isValidPasskeyName,
  addressFromPublicKey,
  getPolicySignature,
  mapAccountsToWallet,
  getActiveSessionOrThrowIfRequired,
  fetchAllWalletAccountsWithCursor,
  getClientSignatureMessageForSignup,
  decodeVerificationToken,
  otpRateLimitErrorFrom,
  isAttestedLoginUnavailable,
  getClientSignatureMessageForLogin,
} from "../utils";
import { createStorageManager } from "../__storage__/base";
import {
  boundTargetKey,
  type BoundAuthTarget,
} from "../__storage__/bound-session";
import { CrossPlatformApiKeyStamper } from "../__stampers__/api/base";
import { CrossPlatformPasskeyStamper } from "../__stampers__/passkey/base";
import { AttestedScheme, AttestedStamper } from "@0xkey-io/attested-stamper";

type SignupCaptchaGate<T = ProxyTSignupResponse> = (
  submit: (captchaToken?: string) => Promise<T>,
) => Promise<T>;
import {
  DEFAULT_ETHEREUM_ACCOUNTS,
  DEFAULT_SOLANA_ACCOUNTS,
} from "../0xkey-helpers";
import { jwtDecode } from "jwt-decode";
import { createWalletManager } from "../__wallet__/base";
import { toUtf8Bytes } from "ethers";
import {
  formatHpkeBuf,
  hpkeEncrypt,
  verify,
  verifyBootProof,
  type ParsedManifestEnvelope,
} from "@0xkey-io/crypto";
import { SignatureFormat } from "@0xkey-io/api-key-stamper";
import { encodeFunctionData } from "viem";

/**
 * @internal
 * Gathers all public methods exposed in our core client and turns it into a type that
 * can be used to extend clients created for other packages built off core
 *
 * Should be used to keep any packages that extend this core package in sync with each
 * other, meaning any new additions to core should also be reflected in those packages
 */
type PublicMethods<T> = {
  [K in keyof T as T[K] extends Function ? K : never]: T[K];
};

// Session storage is shared by clients in one JavaScript runtime. Serialize
// commits so a replacement client can write after an in-flight older commit.
let authMutationTail: Promise<unknown> = Promise.resolve();
// Replacement initialization in this runtime waits for native retirement.
// Native storage must independently fence other runtimes and processes.
let authRetirementBarrier: Promise<void> = Promise.resolve();
const webBoundOAuthExperiments = new WeakSet<ZeroXKeyClient>();

/** Internal browser proof hook; intentionally absent from the package index. */
export function enableWebBoundOAuthExperiment(client: ZeroXKeyClient): void {
  webBoundOAuthExperiments.add(client);
}

export type ZeroXKeyClientMethods = Omit<
  PublicMethods<ZeroXKeyClient>,
  | "init"
  | "config"
  | "httpClient"
  | "constructor"
  | "discardUncommittedApiKeyPair"
  | "retireAuthWrites"
  | "setAuthContextGuard"
  | "awaitAuthRetirement"
  | "awaitPendingAuthMutations"
  | "restrictPersistedCredentialsToNewSessions"
  | "completeOauth"
> & {
  completeOauth: (
    params: CompleteOauthParams,
  ) => Promise<BaseAuthResult & { action: AuthAction }>;
};

const ERC20_TRANSFER_ABI = [
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "success", type: "bool" }],
  },
] as const;

const hexToBytes = (hex: string): Uint8Array => {
  const cleanHex = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (cleanHex.length % 2 !== 0) {
    throw new Error("invalid hex string");
  }
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < cleanHex.length; i += 2) {
    bytes[i / 2] = Number.parseInt(cleanHex.slice(i, i + 2), 16);
  }
  return bytes;
};

const utf8Encode = (value: string): Uint8Array =>
  new TextEncoder().encode(value);

const utf8Decode = (value: Uint8Array): string =>
  new TextDecoder().decode(value);

const encryptOtpAttemptBundle = ({
  otpCode,
  publicKey,
  otpEncryptionTargetBundle,
}: {
  otpCode: string;
  publicKey: string;
  otpEncryptionTargetBundle: string;
}): string => {
  const targetBundle = JSON.parse(otpEncryptionTargetBundle) as {
    data: string;
  };
  const targetData = JSON.parse(utf8Decode(hexToBytes(targetBundle.data))) as {
    targetPublic: string;
  };
  const plaintext = utf8Encode(
    JSON.stringify({
      otp_code: otpCode,
      public_key: publicKey,
    }),
  );
  const encrypted = hpkeEncrypt({
    plainTextBuf: plaintext,
    targetKeyBuf: hexToBytes(targetData.targetPublic),
    hpkeInfo: "0xkey_hpke",
  });
  return formatHpkeBuf(encrypted);
};

const accountOrganizationId = (accountRes: unknown): string => {
  if (
    accountRes === null ||
    typeof accountRes !== "object" ||
    Array.isArray(accountRes)
  ) {
    throw new ZeroXKeyError(
      "Invalid account lookup result",
      ZeroXKeyErrorCodes.ACCOUNT_FETCH_ERROR,
    );
  }
  const organizationId = (accountRes as { organizationId?: unknown })
    .organizationId;
  if (
    typeof organizationId !== "string" ||
    (organizationId !== "" && organizationId.trim() === "")
  ) {
    throw new ZeroXKeyError(
      "Invalid account lookup result",
      ZeroXKeyErrorCodes.ACCOUNT_FETCH_ERROR,
    );
  }
  return organizationId;
};

interface AuthDependencies {
  apiKeyStamper?: CrossPlatformApiKeyStamper | undefined;
  passkeyStamper?: CrossPlatformPasskeyStamper | undefined;
  attestedStamper?: AttestedStamper | undefined;
  walletManager?: WalletManagerBase | undefined;
  storageManager?: StorageBase | undefined;
  httpClient?: ZeroXKeySDKClientBase | undefined;
}

export class ZeroXKeyClient {
  config: ZeroXKeySDKClientConfig;
  private authDependencies: AuthDependencies = {};
  private authReady = false;
  private authWritesRetired = false;
  private ownAuthRetirement: Promise<void> = Promise.resolve();
  private initializingStorage: Promise<StorageBase | undefined> | undefined;
  private credentialsScoped = false;
  private authContextGuard?: () => boolean;
  private experimentalBoundTarget: BoundAuthTarget | undefined;
  private readonly experimentalIssuedClients =
    new WeakSet<ZeroXKeySDKClientBase>();

  private currentAuthTarget = (): BoundAuthTarget => ({
    organizationId: this.config.organizationId,
    apiBaseUrl: this.config.apiBaseUrl || "https://api.0xkey.io",
    authProxyUrl: this.config.authProxyUrl || "https://authproxy.0xkey.io",
    authProxyConfigId: this.config.authProxyConfigId,
  });

  private matchesExperimentalTarget = (target: {
    organizationId?: string | undefined;
    apiBaseUrl?: string | undefined;
    authProxyUrl?: string | undefined;
    authProxyConfigId?: string | undefined;
  }): boolean => {
    try {
      if (!target.organizationId || !target.apiBaseUrl || !target.authProxyUrl)
        return false;
      return (
        boundTargetKey({
          organizationId: target.organizationId,
          apiBaseUrl: target.apiBaseUrl,
          authProxyUrl: target.authProxyUrl,
          authProxyConfigId: target.authProxyConfigId,
        }) === boundTargetKey(this.experimentalBoundTarget!)
      );
    } catch {
      return false;
    }
  };

  private assertAuthContextActive = (): void => {
    if (
      this.experimentalBoundTarget &&
      (!this.matchesExperimentalTarget(this.currentAuthTarget()) ||
        (this.authDependencies.httpClient !== undefined &&
          !this.matchesExperimentalTarget(
            this.authDependencies.httpClient.config,
          )))
    )
      this.retireAuthWrites();
    if (this.authWritesRetired || this.authContextGuard?.() === false)
      throw new ZeroXKeyError(
        "Client auth context changed",
        ZeroXKeyErrorCodes.CLIENT_NOT_INITIALIZED,
      );
  };

  /** Bind all credentials issued by this client to its current UI target. */
  setAuthContextGuard = (guard: () => boolean): void => {
    this.authContextGuard = guard;
    this.authDependencies.storageManager?.setAuthContextGuard?.(guard);
    this.authDependencies.apiKeyStamper?.setAuthContextGuard(guard);
  };

  /** Prevents this client from committing further auth storage mutations. */
  retireAuthWrites = (): void => {
    if (this.authWritesRetired) return;
    this.authWritesRetired = true;
    const storage = this.authDependencies.storageManager;
    storage?.revokeAuthAccess?.();
    this.authDependencies.apiKeyStamper?.revokeAuthAccess();
    const storageToRetire = storage
      ? Promise.resolve(storage)
      : this.initializingStorage;
    if (storageToRetire) {
      const retirement = authRetirementBarrier.then(async () => {
        const current = await storageToRetire;
        current?.revokeAuthAccess?.();
        await current?.retireAuthAccess?.();
      });
      authRetirementBarrier = retirement;
      this.ownAuthRetirement = retirement;
      // Preserve the rejection for explicit waiters without an unhandled one.
      void retirement.catch(() => undefined);
    }
  };

  /** Wait for this context's storage retirement hook, when provided. */
  awaitAuthRetirement = (): Promise<void> => this.ownAuthRetirement;

  /** Wait for commits started by clients in this JavaScript runtime. */
  awaitPendingAuthMutations = async (): Promise<void> => {
    await authMutationTail.catch(() => undefined);
  };

  /** Bind this client's storage, HTTP clients, and stamper to new sessions. */
  restrictPersistedCredentialsToNewSessions = (): void => {
    if (this.credentialsScoped) return;
    const storage = this.storageManager;
    if (!storage.restrictToNewSessions) {
      throw new ZeroXKeyError(
        "Credential storage cannot enforce client session scope",
        ZeroXKeyErrorCodes.INVALID_CONFIGURATION,
      );
    }
    storage.restrictToNewSessions();
    this.credentialsScoped = true;
  };

  private commitAuthMutation = async <T>(
    operation: () => Promise<T>,
  ): Promise<T> => {
    const commit = authMutationTail
      .catch(() => undefined)
      .then(async () => {
        if (this.authWritesRetired) {
          throw new ZeroXKeyError(
            "Client auth context changed",
            ZeroXKeyErrorCodes.CLIENT_NOT_INITIALIZED,
          );
        }
        return operation();
      });
    authMutationTail = commit.catch(() => undefined);
    return commit;
  };
  private initPromise?: Promise<void> | undefined;

  private assertAuthReady(): void {
    if (!this.authReady) {
      throw new ZeroXKeyError(
        "Client is not initialized",
        ZeroXKeyErrorCodes.CLIENT_NOT_INITIALIZED,
      );
    }
  }

  get httpClient(): ZeroXKeySDKClientBase {
    this.assertAuthReady();
    return this.authDependencies.httpClient!;
  }
  set httpClient(value: ZeroXKeySDKClientBase) {
    if (
      this.experimentalBoundTarget &&
      (!this.experimentalIssuedClients.has(value) ||
        !this.matchesExperimentalTarget(value.config))
    )
      throw new ZeroXKeyError(
        "Bound OAuth HTTP client was not issued by this client",
        ZeroXKeyErrorCodes.INVALID_CONFIGURATION,
      );
    this.authDependencies.httpClient = value;
  }

  private captureCaptchaTarget(
    captchaToken: string | undefined,
    errorCode: ZeroXKeyErrorCodes,
  ):
    | { client: ZeroXKeySDKClientBase; assertUnchanged: () => void }
    | undefined {
    if (captchaToken === undefined) return undefined;
    return this.captureAuthProxyTarget(errorCode);
  }

  private captureAuthProxyTarget(errorCode: ZeroXKeyErrorCodes): {
    client: ZeroXKeySDKClientBase;
    assertUnchanged: () => void;
  } {
    const client = this.httpClient;
    const configId = this.config.authProxyConfigId;
    const proxyUrl = this.config.authProxyUrl ?? "https://authproxy.0xkey.io";
    const assertUnchanged = () => {
      if (
        !configId ||
        this.httpClient !== client ||
        this.config.authProxyConfigId !== configId ||
        (this.config.authProxyUrl ?? "https://authproxy.0xkey.io") !==
          proxyUrl ||
        client.config.authProxyConfigId !== configId ||
        client.config.authProxyUrl !== proxyUrl
      ) {
        throw new ZeroXKeyError("Captcha client selection changed", errorCode);
      }
    };
    assertUnchanged();
    return { client, assertUnchanged };
  }

  private captureSignupCaptchaTarget(errorCode: ZeroXKeyErrorCodes): {
    client: ZeroXKeySDKClientBase;
    assertUnchanged: () => void;
  } {
    const target = this.captureAuthProxyTarget(errorCode);
    const organizationId = this.config.organizationId;
    const apiBaseUrl = this.config.apiBaseUrl || "https://api.0xkey.io";
    const assertUnchanged = () => {
      target.assertUnchanged();
      if (
        this.config.organizationId !== organizationId ||
        (this.config.apiBaseUrl || "https://api.0xkey.io") !== apiBaseUrl ||
        target.client.config.organizationId !== organizationId ||
        target.client.config.apiBaseUrl !== apiBaseUrl
      ) {
        throw new ZeroXKeyError("Captcha client selection changed", errorCode);
      }
    };
    assertUnchanged();
    return { client: target.client, assertUnchanged };
  }

  private captureCurrentHttpTarget(errorCode: ZeroXKeyErrorCodes): {
    client: ZeroXKeySDKClientBase;
    assertUnchanged: () => void;
  } {
    const client = this.httpClient;
    const configId = client.config.authProxyConfigId;
    const proxyUrl = client.config.authProxyUrl;
    const assertUnchanged = () => {
      if (
        this.httpClient !== client ||
        client.config.authProxyConfigId !== configId ||
        client.config.authProxyUrl !== proxyUrl
      ) {
        throw new ZeroXKeyError(
          "Auth proxy client selection changed",
          errorCode,
        );
      }
    };
    return { client, assertUnchanged };
  }

  private get apiKeyStamper(): CrossPlatformApiKeyStamper | undefined {
    this.assertAuthReady();
    return this.authDependencies.apiKeyStamper;
  }
  private set apiKeyStamper(value: CrossPlatformApiKeyStamper | undefined) {
    this.authDependencies.apiKeyStamper = value;
  }

  private get passkeyStamper(): CrossPlatformPasskeyStamper | undefined {
    this.assertAuthReady();
    return this.authDependencies.passkeyStamper;
  }
  private set passkeyStamper(value: CrossPlatformPasskeyStamper | undefined) {
    this.authDependencies.passkeyStamper = value;
  }

  private get attestedStamper(): AttestedStamper | undefined {
    this.assertAuthReady();
    return this.authDependencies.attestedStamper;
  }
  private set attestedStamper(value: AttestedStamper | undefined) {
    this.authDependencies.attestedStamper = value;
  }

  private get walletManager(): WalletManagerBase | undefined {
    this.assertAuthReady();
    return this.authDependencies.walletManager;
  }
  private set walletManager(value: WalletManagerBase | undefined) {
    this.authDependencies.walletManager = value;
  }

  private get storageManager(): StorageBase {
    this.assertAuthReady();
    return this.authDependencies.storageManager!;
  }
  private set storageManager(value: StorageBase) {
    this.authDependencies.storageManager = value;
  }

  constructor(
    config: ZeroXKeySDKClientConfig,

    // Users can pass in their own stampers, or we will create them. Should we remove this?
    apiKeyStamper?: CrossPlatformApiKeyStamper,
    passkeyStamper?: CrossPlatformPasskeyStamper,
    walletManager?: WalletManagerBase,
    attestedStamper?: AttestedStamper,
  ) {
    this.config = config;

    // Just store any explicitly provided stampers
    this.apiKeyStamper = apiKeyStamper;
    this.passkeyStamper = passkeyStamper;
    this.attestedStamper = attestedStamper;
    this.walletManager = walletManager;

    // Actual initialization will happen in init()
  }

  init(): Promise<void> {
    if (this.authWritesRetired)
      return Promise.reject(
        new ZeroXKeyError(
          "Client auth context changed",
          ZeroXKeyErrorCodes.CLIENT_NOT_INITIALIZED,
        ),
      );
    if (this.initPromise) return this.initPromise;
    if (this.authReady) return Promise.resolve();
    this.authReady = false;
    const priorRetirement = authRetirementBarrier;
    let settleStorage!: (storage?: StorageBase) => void;
    this.initializingStorage = new Promise((resolve) => {
      settleStorage = resolve;
    });
    const experimentalWebCredentials = webBoundOAuthExperiments.has(this);
    const experimentalTarget = experimentalWebCredentials
      ? this.currentAuthTarget()
      : undefined;
    if (experimentalTarget) this.experimentalBoundTarget = experimentalTarget;
    const attempt = Promise.resolve()
      .then(async () => {
        await priorRetirement;
        if (this.authWritesRetired)
          throw new ZeroXKeyError(
            "Client auth context changed",
            ZeroXKeyErrorCodes.CLIENT_NOT_INITIALIZED,
          );
        const target = experimentalTarget ?? this.currentAuthTarget();
        if (experimentalWebCredentials && !isWeb())
          throw new Error("Bound OAuth experiment requires a browser");
        const webBoundOAuthExperiment = experimentalWebCredentials
          ? new (
              await import("../__storage__/web/bound-oauth-experiment")
            ).WebBoundOAuthExperiment(target, () => {
              this.assertAuthContextActive();
              return true;
            })
          : undefined;
        const storageManager =
          webBoundOAuthExperiment ?? (await createStorageManager());
        try {
          if (!storageManager.restrictToNewSessions) {
            throw new ZeroXKeyError(
              "Credential storage cannot enforce client session scope",
              ZeroXKeyErrorCodes.INVALID_CONFIGURATION,
            );
          }
          storageManager.restrictToNewSessions();
          await storageManager.bindTarget?.(target);
        } finally {
          settleStorage(storageManager);
        }
        if (experimentalWebCredentials) this.assertAuthContextActive();
        if (this.authWritesRetired)
          throw new ZeroXKeyError(
            "Client auth context changed",
            ZeroXKeyErrorCodes.CLIENT_NOT_INITIALIZED,
          );
        if (this.authContextGuard)
          storageManager.setAuthContextGuard?.(this.authContextGuard);
        this.credentialsScoped = true;
        const apiKeyStamper = new CrossPlatformApiKeyStamper(
          storageManager,
          webBoundOAuthExperiment,
        );
        if (this.authContextGuard)
          apiKeyStamper.setAuthContextGuard(this.authContextGuard);
        const dependencies: AuthDependencies = {
          ...this.authDependencies,
          storageManager,
          apiKeyStamper,
          attestedStamper: new AttestedStamper(apiKeyStamper),
        };
        const tasks: Promise<void>[] = [apiKeyStamper.init()];
        if (this.config.passkeyConfig) {
          const passkeyStamper = new CrossPlatformPasskeyStamper(
            this.config.passkeyConfig,
          );
          tasks.push(
            passkeyStamper.init().then(() => {
              dependencies.passkeyStamper = passkeyStamper;
            }),
          );
        }
        if (
          this.config.walletConfig?.features?.auth ||
          this.config.walletConfig?.features?.connecting
        ) {
          tasks.push(
            createWalletManager(this.config.walletConfig).then((manager) => {
              dependencies.walletManager = manager;
            }),
          );
        }
        await Promise.all(tasks);
        if (this.authWritesRetired)
          throw new ZeroXKeyError(
            "Client auth context changed",
            ZeroXKeyErrorCodes.CLIENT_NOT_INITIALIZED,
          );
        await authRetirementBarrier;
        if (this.authWritesRetired)
          throw new ZeroXKeyError(
            "Client auth context changed",
            ZeroXKeyErrorCodes.CLIENT_NOT_INITIALIZED,
          );
        dependencies.httpClient = this.buildHttpClient(dependencies);
        this.authDependencies = dependencies;
        this.authReady = true;
      })
      .finally(() => {
        settleStorage(undefined);
        this.initializingStorage = undefined;
        this.initPromise = undefined;
      });
    this.initPromise = attempt;
    return attempt;
  }

  /**
   * Creates a new ZeroXKeySDKClientBase instance with the provided configuration.
   * This method is used internally to create the HTTP client for making API requests,
   * but can also be used to create an additional client with different configurations if needed.
   * By default, it uses the configuration provided during the ZeroXKeyClient initialization.
   *
   * @param params - Optional configuration parameters to override the default client configuration.
   * @param params.apiBaseUrl - The base URL of the 0xkey API (defaults to `https://api.0xkey.io` if not provided).
   * @param params.organizationId - The organization ID to associate requests with.
   * @param params.authProxyUrl - The base URL of the Auth Proxy (defaults to `https://authproxy.0xkey.io` if not provided).
   * @param params.authProxyConfigId - The configuration ID to use when making Auth Proxy requests.
   * @param params.defaultStamperType - The default stamper type to use for signing requests
   *   (overrides automatic detection of ApiKey, Passkey, or Wallet stampers).
   *
   * @returns A new instance of {@link ZeroXKeySDKClientBase} configured with the provided parameters.
   */
  createHttpClient = (
    params?: CreateHttpClientParams,
  ): ZeroXKeySDKClientBase => {
    this.assertAuthReady();
    return this.buildHttpClient(this.authDependencies, params);
  };

  private buildHttpClient = (
    dependencies: AuthDependencies,
    params?: CreateHttpClientParams,
  ): ZeroXKeySDKClientBase => {
    if (this.experimentalBoundTarget) this.assertAuthContextActive();
    let issuedClient: ZeroXKeySDKClientBase | undefined;
    const assertIssuedTarget = (): void => {
      this.assertAuthContextActive();
      if (
        this.experimentalBoundTarget &&
        issuedClient &&
        !this.matchesExperimentalTarget(issuedClient.config)
      ) {
        this.retireAuthWrites();
        throw new ZeroXKeyError(
          "Bound OAuth HTTP target changed",
          ZeroXKeyErrorCodes.INVALID_CONFIGURATION,
        );
      }
    };
    const revocableStamp = (stamper?: TStamper): TStamper | undefined =>
      stamper && {
        stamp: async (input) => {
          assertIssuedTarget();
          const stamp = await stamper.stamp(input);
          assertIssuedTarget();
          return stamp;
        },
      };
    // We can comfortably default to the prod urls here
    const apiBaseUrl =
      params?.apiBaseUrl || this.config.apiBaseUrl || "https://api.0xkey.io";
    const authProxyUrl =
      params?.authProxyUrl ||
      this.config.authProxyUrl ||
      "https://authproxy.0xkey.io";

    const organizationId = params?.organizationId || this.config.organizationId;

    if (
      this.experimentalBoundTarget &&
      !this.matchesExperimentalTarget({
        organizationId,
        apiBaseUrl,
        authProxyUrl,
        authProxyConfigId:
          params?.authProxyConfigId ?? this.config.authProxyConfigId,
      })
    )
      throw new ZeroXKeyError(
        "Bound OAuth HTTP target changed",
        ZeroXKeyErrorCodes.INVALID_CONFIGURATION,
      );

    issuedClient = new ZeroXKeySDKClientBase({
      ...this.config,
      ...params,

      apiBaseUrl,
      authProxyUrl,
      organizationId,
      apiKeyStamper: revocableStamp(dependencies.apiKeyStamper),
      passkeyStamper: revocableStamp(dependencies.passkeyStamper),
      walletStamper: revocableStamp(dependencies.walletManager?.stamper),
      attestedStamper: revocableStamp(dependencies.attestedStamper),
      storageManager: dependencies.storageManager,
      assertActive: assertIssuedTarget,
    });
    if (this.experimentalBoundTarget)
      this.experimentalIssuedClients.add(issuedClient);
    return issuedClient;
  };

  overrideAttestedStamper = async (
    params: OverrideAttestedStamperParams,
  ): Promise<void> => {
    return withZeroXKeyErrorHandling(
      async () => {
        if (!this.attestedStamper) {
          throw new ZeroXKeyError(
            "Attested stamper is not initialized",
            ZeroXKeyErrorCodes.INTERNAL_ERROR,
          );
        }
        const { verificationToken, oidcToken, publicKey } = params;
        if (verificationToken && oidcToken) {
          throw new ZeroXKeyError(
            "Cannot set both verificationToken and oidcToken. Please provide only one.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }
        if ((verificationToken || oidcToken) && !publicKey) {
          throw new ZeroXKeyError(
            "A publicKey must be provided when setting a verificationToken or oidcToken.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }
        if (verificationToken) {
          this.attestedStamper.configure({
            attestedIdentity: verificationToken,
            publicKey: publicKey!,
            scheme: AttestedScheme.P256_VERIFICATION_TOKEN,
          });
        } else if (oidcToken) {
          this.attestedStamper.configure({
            attestedIdentity: oidcToken,
            publicKey: publicKey!,
            scheme: AttestedScheme.P256_OIDC,
          });
        } else {
          this.attestedStamper.clear();
        }
      },
      {
        errorMessage: "Failed to override attested stamper",
        errorCode: ZeroXKeyErrorCodes.INTERNAL_ERROR,
      },
    );
  };

  setMfaHandler = (handler: ZeroXKeySDKClientConfig["onMfaRequired"]): void => {
    if (handler) this.config.onMfaRequired = handler;
    else delete this.config.onMfaRequired;
    const httpClient = this.authDependencies.httpClient;
    if (httpClient) {
      if (handler) httpClient.config.onMfaRequired = handler;
      else delete httpClient.config.onMfaRequired;
    }
  };

  /**
   * Creates a new passkey authenticator for the user.
   *
   * - This function generates a new passkey attestation and challenge, suitable for registration with the user's device.
   * - Handles both web and React Native environments, automatically selecting the appropriate passkey creation flow.
   * - The resulting attestation and challenge can be used to register the passkey with 0xkey.
   *
   * @param params.name - display name for the passkey (defaults to a generated name based on the current timestamp).
   * @param params.challenge - challenge string to use for passkey registration. If not provided, a new challenge will be generated.
   * @returns A promise that resolves to {@link CreatePasskeyResult}
   * @throws {ZeroXKeyError} If there is an error during passkey creation, or if the platform is unsupported.
   */
  createPasskey = async (
    params: CreatePasskeyParams,
  ): Promise<CreatePasskeyResult> => {
    const { name: nameFromParams, challenge } = params || {};
    return withZeroXKeyErrorHandling(
      async () => {
        if (!this.passkeyStamper) {
          throw new ZeroXKeyError(
            "Passkey stamper is not initialized",
            ZeroXKeyErrorCodes.INTERNAL_ERROR,
          );
        }

        const name = isValidPasskeyName(
          nameFromParams || `passkey-${Date.now()}`,
        );

        let passkey: { encodedChallenge: string; attestation: v1Attestation };
        if (isWeb()) {
          const res = await this.passkeyStamper.createWebPasskey({
            publicKey: {
              user: {
                name,
                displayName: name,
              },
              ...(challenge && { challenge }),
            },
          });
          if (!res) {
            throw new ZeroXKeyError(
              "Failed to create Web passkey",
              ZeroXKeyErrorCodes.INTERNAL_ERROR,
            );
          }
          passkey = {
            encodedChallenge: res?.encodedChallenge,
            attestation: res?.attestation,
          };
        } else if (isReactNative()) {
          const res = await this.passkeyStamper.createReactNativePasskey({
            name,
            displayName: name,
          });
          if (!res) {
            throw new ZeroXKeyError(
              "Failed to create React Native passkey",
              ZeroXKeyErrorCodes.INTERNAL_ERROR,
            );
          }
          passkey = {
            encodedChallenge: res?.challenge,
            attestation: res?.attestation,
          };
        } else {
          throw new ZeroXKeyError(
            "Unsupported platform for passkey creation",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        return passkey;
      },
      {
        errorMessage: "Failed to create passkey",
        errorCode: ZeroXKeyErrorCodes.CREATE_PASSKEY_ERROR,
        customErrorsByMessages: {
          "timed out or was not allowed": {
            message: "Passkey creation was cancelled by the user.",
            code: ZeroXKeyErrorCodes.SELECT_PASSKEY_CANCELLED,
          },
        },
      },
    );
  };

  /**
   * Logs out the current client session.
   *
   * - This function clears the specified session and removes any associated key pairs from storage.
   * - If a sessionKey is provided, it logs out from that session; otherwise, it logs out from the active session.
   * - Cleans up any api keys associated with the session.
   *
   * @param params.sessionKey - session key to specify which session to log out from (defaults to the active session).
   * @returns A promise that resolves when the logout process is complete.
   * @throws {ZeroXKeyError} If there is no active session or if there is an error during the logout process.
   */
  logout = async (params?: LogoutParams): Promise<void> => {
    return withZeroXKeyErrorHandling(
      async () => {
        const sessionKey =
          params?.sessionKey ??
          (await this.storageManager.getActiveSessionKey());
        if (!sessionKey) {
          throw new ZeroXKeyError(
            "No active session found to log out from.",
            ZeroXKeyErrorCodes.NO_SESSION_FOUND,
          );
        }
        await this.clearSession({ sessionKey });
      },
      {
        errorMessage: "Failed to log out",
        errorCode: ZeroXKeyErrorCodes.LOGOUT_ERROR,
      },
    );
  };

  /**
   * Logs in a user using a passkey, optionally specifying the public key, session key, and session expiration.
   *
   * - This function initiates the login process with a passkey and handles session creation and storage.
   * - If a public key is not provided, a new key pair will be generated for authentication.
   * - If a session key is not provided, the default session key will be used.
   * - The session expiration can be customized via the expirationSeconds parameter.
   * - Handles cleanup of unused key pairs if login fails.
   *
   * @param params.publicKey - public key to use for authentication. If not provided, a new key pair will be generated.
   * @param params.sessionKey - session key to use for session creation (defaults to the default session key).
   * @param params.expirationSeconds - session expiration time in seconds (defaults to the configured default).
   * @param params.organizationId - organization ID to target (defaults to the session's organization ID or the parent organization ID).
   * @returns A promise that resolves to a {@link PasskeyAuthResult}, which includes:
   *          - `sessionToken`: the signed JWT session token.
   *          - `credentialId`: an empty string.
   * @throws {ZeroXKeyError} If there is an error during the passkey login process or if the user cancels the passkey prompt.
   */
  loginWithPasskey = async (
    params?: LoginWithPasskeyParams,
  ): Promise<PasskeyAuthResult> => {
    let generatedPublicKey: string | undefined = undefined;
    return await withZeroXKeyErrorHandling(
      async () => {
        generatedPublicKey =
          params?.publicKey || (await this.apiKeyStamper?.createKeyPair());
        const sessionKey = params?.sessionKey || SessionKey.DefaultSessionkey;

        const expirationSeconds =
          params?.expirationSeconds || DEFAULT_SESSION_EXPIRATION_IN_SECONDS;

        if (!generatedPublicKey) {
          throw new ZeroXKeyError(
            "A publickey could not be found or generated.",
            ZeroXKeyErrorCodes.INTERNAL_ERROR,
          );
        }
        const sessionResponse = await this.httpClient.stampLogin(
          {
            publicKey: generatedPublicKey,
            organizationId:
              params?.organizationId ?? this.config.organizationId,
            expirationSeconds,
          },
          StamperType.Passkey,
        );

        await this.storeSession({
          sessionToken: sessionResponse.session,
          sessionKey,
        });

        generatedPublicKey = undefined; // Key pair was successfully used, set to null to prevent cleanup

        return {
          sessionToken: sessionResponse.session,

          // TODO: can we return the credentialId here?
          // from a quick glance this is going to be difficult
          // for now we return an empty string
          credentialId: "",
        };
      },
      {
        errorMessage: "Unable to log in with the provided passkey",
        errorCode: ZeroXKeyErrorCodes.PASSKEY_LOGIN_AUTH_ERROR,
        customErrorsByMessages: {
          "timed out or was not allowed": {
            message: "Passkey login was cancelled by the user.",
            code: ZeroXKeyErrorCodes.SELECT_PASSKEY_CANCELLED,
          },
        },
      },
      {
        finallyFn: async () => {
          if (generatedPublicKey) {
            try {
              await this.apiKeyStamper?.deleteKeyPair(generatedPublicKey);
            } catch (cleanupError) {
              throw new ZeroXKeyError(
                `Failed to clean up generated key pair`,
                ZeroXKeyErrorCodes.KEY_PAIR_CLEANUP_ERROR,
                cleanupError,
              );
            }
          }
        },
      },
    );
  };

  /**
   * Signs up a user using a passkey, creating a new sub-organization and session.
   *
   * - This function creates a new passkey authenticator and uses it to register a new sub-organization for the user.
   * - Handles both passkey creation and sub-organization creation in a single flow.
   * - Optionally accepts additional sub-organization parameters, a custom session key, a custom passkey display name, and a custom session expiration.
   * - Uses the local key already bound to the verification token for signup and Session creation.
   * - Stores the resulting session token and manages cleanup of unused key pairs.
   *
   * @param params.passkeyDisplayName - display name for the passkey (defaults to a generated name based on the current timestamp).
   * @param params.challenge - challenge string to use for passkey registration. If not provided, a new challenge will be generated.
   * @param params.expirationSeconds - session expiration time in seconds (defaults to the configured default).
   * @param params.createSubOrgParams - parameters for creating a sub-organization (e.g., authenticators, user metadata).
   * @param params.sessionKey - session key to use for storing the session (defaults to the default session key).
   * @param params.organizationId - organization ID to target (defaults to the session's organization ID or the parent organization ID).
   * @returns A promise that resolves to a {@link PasskeyAuthResult}, which includes:
   *          - `sessionToken`: the signed JWT session token.
   *          - `credentialId`: the credential ID associated with the passkey created.
   * @throws {ZeroXKeyError} If there is an error during passkey creation, sub-organization creation, or session storage.
   */
  signUpWithPasskey = async (
    params?: SignUpWithPasskeyParams,
    withSignupCaptcha?: SignupCaptchaGate,
  ): Promise<PasskeyAuthResult> => {
    const {
      passkeyDisplayName,
      challenge,
      expirationSeconds = DEFAULT_SESSION_EXPIRATION_IN_SECONDS,
      createSubOrgParams,
      sessionKey = SessionKey.DefaultSessionkey,
      organizationId,
      captchaToken,
    } = params || {};

    let generatedPublicKey: string | undefined = undefined;
    return withZeroXKeyErrorHandling(
      async () => {
        if (withSignupCaptcha && captchaToken !== undefined) {
          throw new ZeroXKeyError(
            "Conflicting Captcha sources",
            ZeroXKeyErrorCodes.PASSKEY_SIGNUP_AUTH_ERROR,
          );
        }
        const captchaTarget = withSignupCaptcha
          ? this.captureSignupCaptchaTarget(
              ZeroXKeyErrorCodes.PASSKEY_SIGNUP_AUTH_ERROR,
            )
          : this.captureCaptchaTarget(
              captchaToken,
              ZeroXKeyErrorCodes.PASSKEY_SIGNUP_AUTH_ERROR,
            );
        generatedPublicKey = await this.apiKeyStamper?.createKeyPair();
        const passkeyName = passkeyDisplayName || `passkey-${Date.now()}`;

        // A passkey will be created automatically when you call this function. The name is passed in
        const passkey = await this.createPasskey({
          name: passkeyName,
          ...(challenge && { challenge }),
        });

        if (!passkey) {
          throw new ZeroXKeyError(
            "Failed to create passkey: encoded challenge or attestation is missing",
            ZeroXKeyErrorCodes.INTERNAL_ERROR,
          );
        }

        const signUpBody = buildSignUpBody({
          createSubOrgParams: {
            ...createSubOrgParams,
            authenticators: [
              ...(createSubOrgParams?.authenticators ?? []), // Any extra authenticators can be passed into createSubOrgParams
              {
                // Add our passkey that we made earlier.
                authenticatorName: passkeyName, // Ensure the name in orgData is the same name as the created passkey
                challenge: passkey.encodedChallenge,
                attestation: passkey.attestation,
              },
            ],
            apiKeys: [
              {
                apiKeyName: `passkey-auth-${generatedPublicKey}`,
                publicKey: generatedPublicKey!,
                curveType: "API_KEY_CURVE_P256",
                expirationSeconds: "60",
              },
            ],
          },
        });

        captchaTarget?.assertUnchanged();
        let submitted = false;
        const submitSignup = (token?: string) => {
          if (submitted) throw new Error("Signup already submitted");
          submitted = true;
          captchaTarget?.assertUnchanged();
          return (captchaTarget?.client ?? this.httpClient).proxySignup(
            signUpBody,
            token,
          );
        };
        const res = withSignupCaptcha
          ? await withSignupCaptcha(submitSignup)
          : await submitSignup(captchaToken);
        if (!submitted) throw new Error("Signup was not submitted");
        captchaTarget?.assertUnchanged();

        if (!res) {
          throw new ZeroXKeyError(
            `Sign up failed`,
            ZeroXKeyErrorCodes.PASSKEY_SIGNUP_AUTH_ERROR,
          );
        }

        const newGeneratedKeyPair = await this.apiKeyStamper?.createKeyPair();
        this.apiKeyStamper?.setTemporaryPublicKey(generatedPublicKey!);

        const sessionResponse = await this.httpClient.stampLogin({
          publicKey: newGeneratedKeyPair!,
          organizationId: organizationId ?? this.config.organizationId,
          expirationSeconds,
        });

        await Promise.all([
          this.apiKeyStamper?.deleteKeyPair(generatedPublicKey!),
          this.storeSession({
            sessionToken: sessionResponse.session,
            sessionKey,
          }),
        ]);

        generatedPublicKey = undefined; // Key pair was successfully used, set to null to prevent cleanup

        return {
          sessionToken: sessionResponse.session,
          appProofs: res.appProofs,
          credentialId: passkey.attestation.credentialId,
        };
      },
      {
        errorCode: ZeroXKeyErrorCodes.PASSKEY_SIGNUP_AUTH_ERROR,
        errorMessage: "Failed to sign up with passkey",
      },
      {
        finallyFn: async () => {
          this.apiKeyStamper?.clearTemporaryPublicKey();
          if (generatedPublicKey) {
            try {
              await this.apiKeyStamper?.deleteKeyPair(generatedPublicKey);
            } catch (cleanupError) {
              throw new ZeroXKeyError(
                `Failed to clean up generated key pair`,
                ZeroXKeyErrorCodes.KEY_PAIR_CLEANUP_ERROR,
                cleanupError,
              );
            }
          }
        },
      },
    );
  };

  /**
   * Retrieves wallet providers from the initialized wallet manager.
   *
   * - Optionally filters providers by the specified blockchain chain.
   * - Throws an error if the wallet manager is not initialized.
   *
   * @param chain - optional blockchain chain to filter the returned providers.
   * @returns A promise that resolves to an array of wallet providers.
   * @throws {ZeroXKeyError} If the wallet manager is uninitialized or provider retrieval fails.
   */
  fetchWalletProviders = async (chain?: Chain): Promise<WalletProvider[]> => {
    return withZeroXKeyErrorHandling(
      async () => {
        if (!this.walletManager) {
          throw new ZeroXKeyError(
            "Wallet manager is not initialized",
            ZeroXKeyErrorCodes.WALLET_MANAGER_COMPONENT_NOT_INITIALIZED,
          );
        }

        return await this.walletManager.getProviders(chain);
      },
      {
        errorMessage: "Unable to get wallet providers",
        errorCode: ZeroXKeyErrorCodes.FETCH_WALLETS_ERROR,
      },
    );
  };

  /**
   * Connects the specified wallet account.
   *
   * - Requires the wallet manager and its connector to be initialized.
   *
   * @param walletProvider - wallet provider to connect.
   * @returns A promise that resolves with the connected wallet's address.
   * @throws {ZeroXKeyError} If the wallet manager is uninitialized or the connection fails.
   */
  connectWalletAccount = async (
    walletProvider: WalletProvider,
  ): Promise<string> => {
    return withZeroXKeyErrorHandling(
      async () => {
        if (!this.walletManager?.connector) {
          throw new ZeroXKeyError(
            "Wallet connector is not initialized",
            ZeroXKeyErrorCodes.WALLET_MANAGER_COMPONENT_NOT_INITIALIZED,
          );
        }
        return await this.walletManager.connector.connectWalletAccount(
          walletProvider,
        );
      },
      {
        errorMessage: "Unable to connect wallet account",
        errorCode: ZeroXKeyErrorCodes.CONNECT_WALLET_ACCOUNT_ERROR,
        customErrorsByMessages: {
          "WalletConnect: The connection request has expired. Please scan the QR code again.":
            {
              message:
                "Your WalletConnect session expired. Please scan the QR code again.",
              code: ZeroXKeyErrorCodes.WALLET_CONNECT_EXPIRED,
            },
          "User rejected the request": {
            message: "Connect wallet was cancelled by the user.",
            code: ZeroXKeyErrorCodes.CONNECT_WALLET_CANCELLED,
          },
        },
      },
    );
  };

  /**
   * Disconnects the specified wallet account.
   *
   * - Requires the wallet manager and its connector to be initialized.
   *
   * @param walletProvider - wallet provider to disconnect.
   * @returns A promise that resolves once the wallet account is disconnected.
   * @throws {ZeroXKeyError} If the wallet manager is uninitialized or the disconnection fails.
   */
  disconnectWalletAccount = async (walletProvider: WalletProvider) => {
    return withZeroXKeyErrorHandling(
      async () => {
        if (!this.walletManager?.connector) {
          throw new ZeroXKeyError(
            "Wallet connector is not initialized",
            ZeroXKeyErrorCodes.WALLET_MANAGER_COMPONENT_NOT_INITIALIZED,
          );
        }

        await this.walletManager.connector.disconnectWalletAccount(
          walletProvider,
        );
      },
      {
        errorMessage: "Unable to disconnect wallet account",
        errorCode: ZeroXKeyErrorCodes.DISCONNECT_WALLET_ACCOUNT_ERROR,
      },
    );
  };

  /**
   * Switches the wallet provider associated with a given wallet account
   * to a different chain.
   *
   * - Requires the wallet manager and its connector to be initialized
   * - Only works for connected wallet accounts
   * - Looks up the provider for the given account address
   * - Does nothing if the provider is already on the desired chain.
   *
   * @param params.walletAccount - The wallet account whose provider should be switched.
   * @param params.chainOrId - The target chain, specified as a chain ID string or a SwitchableChain object.
   * @param params.walletProviders - Optional list of wallet providers to search; falls back to `fetchWalletProviders()` if omitted.
   * @returns A promise that resolves once the chain switch is complete.
   *
   * @throws {ZeroXKeyError} If the wallet manager is uninitialized, the provider is not connected, or the switch fails.
   */
  switchWalletAccountChain = async (
    params: SwitchWalletAccountChainParams,
  ): Promise<void> => {
    const { walletAccount, chainOrId, walletProviders } = params;

    return withZeroXKeyErrorHandling(
      async () => {
        if (!this.walletManager?.connector) {
          throw new ZeroXKeyError(
            "Wallet connector is not initialized",
            ZeroXKeyErrorCodes.WALLET_MANAGER_COMPONENT_NOT_INITIALIZED,
          );
        }

        if (walletAccount.source === WalletSource.Embedded) {
          throw new ZeroXKeyError(
            "You can only switch chains for connected wallet accounts",
            ZeroXKeyErrorCodes.NOT_FOUND,
          );
        }

        const providers =
          walletProviders ?? (await this.fetchWalletProviders());
        const walletProvider = findWalletProviderFromAddress(
          walletAccount.address,
          providers,
        );

        if (!walletProvider) {
          throw new ZeroXKeyError(
            "Wallet provider not found",
            ZeroXKeyErrorCodes.SWITCH_WALLET_CHAIN_ERROR,
          );
        }

        // if the wallet provider is already on the desired chain, do nothing
        if (walletProvider.chainInfo.namespace === chainOrId) {
          return;
        }

        await this.walletManager.connector.switchChain(
          walletProvider,
          chainOrId,
        );
      },
      {
        errorMessage: "Unable to switch wallet account chain",
        errorCode: ZeroXKeyErrorCodes.SWITCH_WALLET_CHAIN_ERROR,
      },
    );
  };

  /**
   * Builds and signs a wallet login request without submitting it to 0xkey.
   *
   * - This function prepares a signed request for wallet authentication, which can later be used
   *   to log in or sign up a user with 0xkey.
   * - It initializes the wallet stamper, ensures a valid session public key (generating one if needed),
   *   and signs the login intent with the connected wallet.
   * - For Ethereum wallets, derives the public key from the stamped request header.
   * - For Solana wallets, retrieves the public key directly from the connected wallet.
   * - The signed request is not sent to 0xkey immediately; it is meant to be used in a subsequent flow
   *   (e.g., `loginOrSignupWithWallet`) where sub-organization existence is verified or created first.
   *
   * @param params.walletProvider - the wallet provider used for authentication and signing.
   * @param params.publicKey - optional pre-generated session public key (auto-generated if not provided).
   * @param params.expirationSeconds - optional session expiration time in seconds (defaults to the configured default).
   * @returns A promise resolving to an object containing:
   *          - `signedRequest`: the signed wallet login request.
   *          - `publicKey`: the public key associated with the signed request.
   * @throws {ZeroXKeyError} If the wallet stamper is not initialized, the signing process fails,
   *                        or the public key cannot be derived or generated.
   */
  buildWalletLoginRequest = async (
    params: BuildWalletLoginRequestParams,
  ): Promise<BuildWalletLoginRequestResult> => {
    const { walletProvider, publicKey: providedPublicKey } = params;
    const expirationSeconds =
      params.expirationSeconds || DEFAULT_SESSION_EXPIRATION_IN_SECONDS;

    let generatedPublicKey: string | undefined = undefined;
    return withZeroXKeyErrorHandling(
      async () => {
        if (!this.walletManager?.stamper) {
          throw new ZeroXKeyError(
            "Wallet stamper is not initialized",
            ZeroXKeyErrorCodes.WALLET_MANAGER_COMPONENT_NOT_INITIALIZED,
          );
        }

        const futureSessionPublicKey =
          providedPublicKey ??
          (generatedPublicKey = await this.apiKeyStamper?.createKeyPair());

        if (!futureSessionPublicKey) {
          throw new ZeroXKeyError(
            "Failed to find or generate a public key for building the wallet login request",
            ZeroXKeyErrorCodes.WALLET_BUILD_LOGIN_REQUEST_ERROR,
          );
        }

        this.walletManager.stamper.setProvider(
          walletProvider.interfaceType,
          walletProvider,
        );

        // here we sign the request with the wallet, but we don't send it to 0xkey yet
        // this is because we need to check if the subOrg exists first, and create one if it doesn't
        // once we have the subOrg for the publicKey, we then can send the request to 0xkey
        const signedRequest = await withZeroXKeyErrorHandling(
          async () => {
            return this.httpClient.stampStampLogin(
              {
                publicKey: futureSessionPublicKey,
                organizationId: this.config.organizationId,
                expirationSeconds,
              },
              StamperType.Wallet,
            );
          },
          {
            errorMessage: "Failed to create stamped request for wallet login",
            errorCode: ZeroXKeyErrorCodes.WALLET_BUILD_LOGIN_REQUEST_ERROR,
            customErrorsByMessages: {
              "WalletConnect: The connection request has expired. Please scan the QR code again.":
                {
                  message:
                    "Your WalletConnect session expired. Please scan the QR code again.",
                  code: ZeroXKeyErrorCodes.WALLET_CONNECT_EXPIRED,
                },
              "Failed to sign the message": {
                message: "Wallet auth was cancelled by the user.",
                code: ZeroXKeyErrorCodes.CONNECT_WALLET_CANCELLED,
              },
            },
          },
        );

        if (!signedRequest) {
          throw new ZeroXKeyError(
            "Failed to create stamped request for wallet login",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }

        // the wallet's public key is embedded in the stamp header by the wallet stamper
        // so we extract it from there
        const publicKey = getPublicKeyFromStampHeader(
          signedRequest.stamp.stampHeaderValue,
        );

        return {
          signedRequest,
          publicKey,
        };
      },
      {
        errorCode: ZeroXKeyErrorCodes.WALLET_BUILD_LOGIN_REQUEST_ERROR,
        errorMessage: "Failed to build wallet login request",
        catchFn: async () => {
          if (generatedPublicKey) {
            try {
              await this.apiKeyStamper?.deleteKeyPair(generatedPublicKey);
            } catch (cleanupError) {
              throw new ZeroXKeyError(
                `Failed to clean up generated key pair`,
                ZeroXKeyErrorCodes.KEY_PAIR_CLEANUP_ERROR,
                cleanupError,
              );
            }
          }
        },
      },
    );
  };

  /**
   * Logs in a user using the specified wallet provider.
   *
   * - This function logs in a user by authenticating with the provided wallet provider via a wallet-based signature.
   * - If a public key is not provided, a new one will be generated for authentication.
   * - Optionally accepts a custom session key and session expiration time.
   * - Stores the resulting session token under the specified session key, or the default session key if not provided.
   * - Throws an error if a public key cannot be found or generated, or if the login process fails.
   *
   * @param params.walletProvider - wallet provider to use for authentication.
   * @param params.publicKey - optional public key to associate with the session (generated if not provided).
   * @param params.sessionKey - optional key to store the session under (defaults to the default session key).
   * @param params.expirationSeconds - optional session expiration time in seconds (defaults to the configured default).
   * @param params.organizationId - organization ID to target (defaults to the session's organization ID or the parent organization ID).
   * @returns A promise that resolves to a {@link WalletAuthResult}, which includes:
   *          - `sessionToken`: the signed JWT session token.
   *          - `address`: the authenticated wallet address.
   * @throws {ZeroXKeyError} If the wallet stamper is uninitialized, a public key cannot be found or generated, or login fails.
   */
  loginWithWallet = async (
    params: LoginWithWalletParams,
  ): Promise<WalletAuthResult> => {
    const { walletProvider, sessionKey = SessionKey.DefaultSessionkey } =
      params;

    return withZeroXKeyErrorHandling(
      async () => {
        const { signedRequest, publicKey } =
          await this.buildWalletLoginRequest(params);

        const sessionResponse =
          await this.httpClient.sendSignedRequest<TStampLoginResponse>(
            signedRequest,
          );

        const sessionToken = sessionResponse.session;
        if (!sessionToken) {
          throw new ZeroXKeyError(
            "Session token not found in the response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }

        await this.storeSession({
          sessionToken: sessionResponse.session,
          sessionKey,
        });

        return {
          sessionToken: sessionResponse.session,
          address: addressFromPublicKey(
            walletProvider.chainInfo.namespace,
            publicKey,
          ),
        };
      },
      {
        errorMessage: "Unable to log in with the provided wallet",
        errorCode: ZeroXKeyErrorCodes.WALLET_LOGIN_AUTH_ERROR,
      },
    );
  };

  /**
   * Signs up a user using a wallet, creating a new sub-organization and session.
   *
   * - This function creates a new wallet authenticator and uses it to register a new sub-organization for the user.
   * - Handles both wallet authentication and sub-organization creation in a single flow.
   * - Optionally accepts additional sub-organization parameters, a custom session key, and a custom session expiration.
   * - Automatically generates additional API key pairs for authentication and session management.
   * - Stores the resulting session token under the specified session key, or the default session key if not provided, and manages cleanup of unused key pairs.
   *
   * @param params.walletProvider - wallet provider to use for authentication.
   * @param params.createSubOrgParams - parameters for creating a sub-organization (e.g., authenticators, user metadata).
   * @param params.sessionKey - session key to use for storing the session (defaults to the default session key).
   * @param params.expirationSeconds - session expiration time in seconds (defaults to the configured default).
   * @param params.organizationId - organization ID to target (defaults to the session's organization ID or the parent organization ID).
   * @returns A promise that resolves to a {@link WalletAuthResult}, which includes:
   *          - `sessionToken`: the signed JWT session token.
   *          - `address`: the authenticated wallet address.
   * @throws {ZeroXKeyError} If there is an error during wallet authentication, sub-organization creation, session storage, or cleanup.
   */
  signUpWithWallet = async (
    params: SignUpWithWalletParams,
    withSignupCaptcha?: SignupCaptchaGate,
  ): Promise<WalletAuthResult> => {
    const {
      walletProvider,
      createSubOrgParams,
      sessionKey = SessionKey.DefaultSessionkey,
      captchaToken,
    } = params;

    return withZeroXKeyErrorHandling(
      async () => {
        if (withSignupCaptcha && captchaToken !== undefined) {
          throw new ZeroXKeyError(
            "Conflicting Captcha sources",
            ZeroXKeyErrorCodes.WALLET_SIGNUP_AUTH_ERROR,
          );
        }
        const captchaTarget = withSignupCaptcha
          ? this.captureSignupCaptchaTarget(
              ZeroXKeyErrorCodes.WALLET_SIGNUP_AUTH_ERROR,
            )
          : this.captureCaptchaTarget(
              captchaToken,
              ZeroXKeyErrorCodes.WALLET_SIGNUP_AUTH_ERROR,
            );
        const { signedRequest, publicKey } =
          await this.buildWalletLoginRequest(params);

        const signUpBody = buildSignUpBody({
          createSubOrgParams: {
            ...createSubOrgParams,
            apiKeys: [
              {
                apiKeyName: `wallet-auth:${publicKey}`,
                publicKey: publicKey,
                curveType: getCurveTypeFromProvider(walletProvider),
              },
            ],
          },
        });

        captchaTarget?.assertUnchanged();
        let submitted = false;
        const submitSignup = (token?: string) => {
          if (submitted) throw new Error("Signup already submitted");
          submitted = true;
          captchaTarget?.assertUnchanged();
          return (captchaTarget?.client ?? this.httpClient).proxySignup(
            signUpBody,
            token,
          );
        };
        const res = withSignupCaptcha
          ? await withSignupCaptcha(submitSignup)
          : await submitSignup(captchaToken);
        if (!submitted) throw new Error("Signup was not submitted");
        captchaTarget?.assertUnchanged();

        if (!res) {
          throw new ZeroXKeyError(
            `Sign up failed`,
            ZeroXKeyErrorCodes.WALLET_SIGNUP_AUTH_ERROR,
          );
        }

        // now we can send the stamped request to 0xkey
        const sessionResponse =
          await this.httpClient.sendSignedRequest<TStampLoginResponse>(
            signedRequest,
          );
        const sessionToken = sessionResponse.session;
        if (!sessionToken) {
          throw new ZeroXKeyError(
            "Session token not found in the response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }

        await this.storeSession({
          sessionToken: sessionToken,
          sessionKey,
        });

        return {
          sessionToken: sessionToken,
          appProofs: res.appProofs,
          address: addressFromPublicKey(
            walletProvider.chainInfo.namespace,
            publicKey,
          ),
        };
      },
      {
        errorMessage: "Failed to sign up with wallet",
        errorCode: ZeroXKeyErrorCodes.WALLET_SIGNUP_AUTH_ERROR,
      },
    );
  };

  /**
   * Logs in an existing user or signs up a new user using a wallet, creating a new sub-organization if needed.
   *
   * - This function attempts to log in the user by stamping a login request with the provided wallet.
   * - If the wallet’s public key is not associated with an existing sub-organization, a new one is created.
   * - Handles both wallet authentication and sub-organization creation in a single flow.
   * - For Ethereum wallets, derives the public key from the signed request header; for Solana wallets, retrieves it directly from the wallet.
   * - Optionally accepts additional sub-organization parameters, a custom session key, and a custom session expiration.
   * - Stores the resulting session token under the specified session key, or the default session key if not provided.
   *
   * @param params.walletProvider - wallet provider to use for authentication.
   * @param params.publicKey - optional public key to associate with the session (generated if not provided).
   * @param params.createSubOrgParams - optional parameters for creating a sub-organization (e.g., authenticators, user metadata).
   * @param params.sessionKey - session key to use for storing the session (defaults to the default session key).
   * @param params.expirationSeconds - session expiration time in seconds (defaults to the configured default).
   * @param params.organizationId - organization ID to target (defaults to the session's organization ID or the parent organization ID).
   * @returns A promise that resolves to an object containing:
   *          - `sessionToken`: the signed JWT session token.
   *          - `address`: the authenticated wallet address.
   *          - `action`: whether the flow resulted in a login or signup ({@link AuthAction}).
   * @throws {ZeroXKeyError} If there is an error during wallet authentication, sub-organization creation, or session storage.
   */
  loginOrSignupWithWallet = async (
    params: LoginOrSignupWithWalletParams,
    withSignupCaptcha?: SignupCaptchaGate,
  ): Promise<WalletAuthResult & { action: AuthAction }> => {
    const {
      walletProvider,
      createSubOrgParams,
      sessionKey = SessionKey.DefaultSessionkey,
      captchaToken,
    } = params;

    return withZeroXKeyErrorHandling(
      async () => {
        if (withSignupCaptcha && captchaToken !== undefined) {
          throw new ZeroXKeyError(
            "Conflicting Captcha sources",
            ZeroXKeyErrorCodes.WALLET_SIGNUP_AUTH_ERROR,
          );
        }
        const captchaTarget = withSignupCaptcha
          ? this.captureSignupCaptchaTarget(
              ZeroXKeyErrorCodes.WALLET_SIGNUP_AUTH_ERROR,
            )
          : this.captureCaptchaTarget(
              captchaToken,
              ZeroXKeyErrorCodes.WALLET_SIGNUP_AUTH_ERROR,
            );
        const { signedRequest, publicKey } =
          await this.buildWalletLoginRequest(params);
        captchaTarget?.assertUnchanged();

        // here we check if the subOrg exists and create one
        // then we send off the stamped request to 0xkey

        const accountRes = await (
          captchaTarget?.client ?? this.httpClient
        ).proxyGetAccount({
          filterType: FilterType.PublicKey,
          filterValue: publicKey,
        });
        captchaTarget?.assertUnchanged();

        const subOrganizationId = accountOrganizationId(accountRes);

        // if there is no subOrganizationId, we create one
        let signupRes: ProxyTSignupResponse | undefined;
        if (!subOrganizationId) {
          const signUpBody = buildSignUpBody({
            createSubOrgParams: {
              ...createSubOrgParams,
              apiKeys: [
                {
                  apiKeyName: `wallet-auth:${publicKey}`,
                  publicKey: publicKey,
                  curveType: getCurveTypeFromProvider(walletProvider),
                },
              ],
            },
          });

          let submitted = false;
          const submitSignup = (token?: string) => {
            if (submitted) throw new Error("Signup already submitted");
            submitted = true;
            captchaTarget?.assertUnchanged();
            return (captchaTarget?.client ?? this.httpClient).proxySignup(
              signUpBody,
              token,
            );
          };
          signupRes = withSignupCaptcha
            ? await withSignupCaptcha(submitSignup)
            : await submitSignup(captchaToken);
          if (!submitted) throw new Error("Signup was not submitted");
          captchaTarget?.assertUnchanged();

          if (!signupRes) {
            throw new ZeroXKeyError(
              `Sign up failed`,
              ZeroXKeyErrorCodes.WALLET_SIGNUP_AUTH_ERROR,
            );
          }
        }

        // now we can send the stamped request to 0xkey
        const sessionResponse =
          await this.httpClient.sendSignedRequest<TStampLoginResponse>(
            signedRequest,
          );
        const sessionToken = sessionResponse.session;
        if (!sessionToken) {
          throw new ZeroXKeyError(
            "Session token not found in the response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }

        await this.storeSession({
          sessionToken: sessionToken,
          sessionKey,
        });

        return {
          sessionToken: sessionToken,
          appProofs: signupRes?.appProofs,
          address: addressFromPublicKey(
            walletProvider.chainInfo.namespace,
            publicKey,
          ),

          // if the subOrganizationId exists, it means the user is logging in
          action: subOrganizationId ? AuthAction.LOGIN : AuthAction.SIGNUP,
        };
      },
      {
        errorCode: ZeroXKeyErrorCodes.WALLET_LOGIN_OR_SIGNUP_ERROR,
        errorMessage: "Failed to log in or sign up with wallet",
      },
    );
  };

  /**
   * Initializes the OTP process by sending an OTP code to the provided contact.
   *
   * - This function initiates the OTP flow by sending a one-time password (OTP) code to the user's contact information (email address or phone number) via the auth proxy.
   * - Supports both email and SMS OTP types.
   * - Returns an OTP ID that is required for subsequent OTP verification.
   *
   * @param params.otpType - type of OTP to initialize (OtpType.Email or OtpType.Sms).
   * @param params.contact - contact information for the user (e.g., email address or phone number).
   * @param params.organizationId - optional organization ID to target (defaults to the session's organization ID or the parent organization ID).
   * @returns A promise that resolves to the OTP ID required for verification.
   * @throws {ZeroXKeyError} If there is an error during the OTP initialization process or if the maximum number of OTPs has been reached.
   * @throws {ZeroXKeyRateLimitError} With code `OTP_RESEND_COOLDOWN` or `OTP_INIT_RATE_LIMITED` when the server asks the caller to wait; `retryAfterSeconds` carries the wait when known.
   *
   * Concurrent calls for the same contact and auth proxy target share one request
   * (only one code is sent); the shared request is forgotten once it settles.
   */
  initOtp = async (params: InitOtpParams): Promise<InitOtpResult> => {
    const key = this.initOtpKey(params);
    const inFlight = this.initOtpInFlight.get(key);
    if (inFlight) return inFlight;

    const request: Promise<InitOtpResult> = this.sendInitOtp(params).finally(
      () => {
        if (this.initOtpInFlight.get(key) === request) {
          this.initOtpInFlight.delete(key);
        }
      },
    );
    this.initOtpInFlight.set(key, request);
    return request;
  };

  private readonly initOtpInFlight = new Map<string, Promise<InitOtpResult>>();

  private initOtpKey({ otpType, contact }: InitOtpParams): string {
    const target = this.authDependencies.httpClient?.config ?? this.config;
    const trimmed = String(contact ?? "").trim();
    return JSON.stringify([
      otpType,
      otpType === OtpType.Email ? trimmed.toLowerCase() : trimmed,
      target.organizationId,
      target.authProxyUrl,
      target.authProxyConfigId,
    ]);
  }

  private sendInitOtp = async (
    params: InitOtpParams,
  ): Promise<InitOtpResult> => {
    const { captchaToken, otpType, contact } = params;
    return withZeroXKeyErrorHandling(
      async () => {
        const initOtpRes = await this.httpClient
          .proxyInitOtpV2({ otpType, contact }, captchaToken)
          .catch((error: unknown) => {
            throw otpRateLimitErrorFrom(error) ?? error;
          });

        if (
          !initOtpRes ||
          !initOtpRes.otpId ||
          !initOtpRes.otpEncryptionTargetBundle
        ) {
          throw new ZeroXKeyError(
            "Failed to initialize OTP: otpId or otpEncryptionTargetBundle is missing",
            ZeroXKeyErrorCodes.INIT_OTP_ERROR,
          );
        }

        return {
          otpId: initOtpRes.otpId,
          otpEncryptionTargetBundle: initOtpRes.otpEncryptionTargetBundle,
        };
      },
      {
        errorMessage: "Failed to initialize OTP",
        errorCode: ZeroXKeyErrorCodes.INIT_OTP_ERROR,
        customErrorsByMessages: {
          "Max number of OTPs have been initiated": {
            message:
              "Maximum number of OTPs has been reached for this contact.",
            code: ZeroXKeyErrorCodes.MAX_OTP_INITIATED_ERROR,
          },
        },
      },
    );
  };

  /**
   * Verifies the OTP code sent to the user.
   *
   * - This function verifies the OTP code entered by the user against the OTP sent to their contact information (email or phone) using the auth proxy.
   * - If verification is successful, it returns the sub-organization ID associated with the contact (if it exists) and a verification token.
   * - The verification token can be used for subsequent login or sign-up flows.
   * - Handles both email and SMS OTP types.
   *
   * @param params.otpId - ID of the OTP to verify (returned from `initOtp`).
   * @param params.otpCode - OTP code entered by the user.
   * @param params.contact - contact information for the user (e.g., email address or phone number).
   * @param params.otpType - type of OTP being verified (OtpType.Email or OtpType.Sms).
   * @param params.publicKey - public key the verification token is bound to for ownership verification (client signature verification during login/signup). This public key is optional; if not provided, a new key pair will be generated.
   * @returns A promise that resolves to an object containing:
   *   - subOrganizationId: sub-organization ID if the contact is already associated with a sub-organization, or an empty string if not.
   *   - verificationToken: verification token to be used for login or sign-up.
   * @throws {ZeroXKeyError} If there is an error during the OTP verification process, such as an invalid code or network failure.
   */
  verifyOtp = async (params: VerifyOtpParams): Promise<VerifyOtpResult> => {
    const target = this.captureCurrentHttpTarget(
      ZeroXKeyErrorCodes.VERIFY_OTP_ERROR,
    );
    const { otpId, otpCode, otpEncryptionTargetBundle, contact, otpType } =
      params;
    const resolvedPublicKey =
      params.publicKey ?? (await this.apiKeyStamper?.createKeyPair());
    target.assertUnchanged();

    return withZeroXKeyErrorHandling(
      async () => {
        const encryptedOtpBundle = encryptOtpAttemptBundle({
          otpCode,
          publicKey: resolvedPublicKey!,
          otpEncryptionTargetBundle,
        });
        const verifyOtpRes = await target.client.proxyVerifyOtpV2({
          otpId,
          encryptedOtpBundle,
        });
        target.assertUnchanged();

        if (!verifyOtpRes) {
          throw new ZeroXKeyError(
            `OTP verification failed`,
            ZeroXKeyErrorCodes.INTERNAL_ERROR,
          );
        }
        const accountRes = await target.client.proxyGetAccount({
          filterType: OtpTypeToFilterTypeMap[otpType],
          filterValue: contact,
          verificationToken: verifyOtpRes.verificationToken,
        });
        target.assertUnchanged();

        const subOrganizationId = accountOrganizationId(accountRes);
        return {
          subOrganizationId: subOrganizationId,
          verificationToken: verifyOtpRes.verificationToken,
        };
      },
      {
        errorMessage: "Failed to verify OTP",
        errorCode: ZeroXKeyErrorCodes.VERIFY_OTP_ERROR,
        customErrorsByMessages: {
          "Invalid OTP code": {
            message: "The provided OTP code is invalid.",
            code: ZeroXKeyErrorCodes.INVALID_OTP_CODE,
          },
        },
      },
    );
  };

  /**
   * Logs in a user using an OTP verification token.
   *
   * - This function logs in a user using the verification token received after OTP verification (from email or SMS).
   * - Signs StampLogin with the local key bound to the verification token.
   * - Stores only the resulting Session, under the specified local session key.
   *
   * @param params.verificationToken - verification token received after OTP verification.
   * @param params.publicKey - deprecated compatibility parameter; must match the token-bound public key.
   * @param params.expirationSeconds - Session lifetime in seconds (defaults to 900).
   * @param params.sessionProfileId - optional Session Profile ID.
   * @param params.organizationId - optional organization ID to target (defaults to the verified subOrg ID linked to the verification token contact).
   * @param params.invalidateExisting - flag to invalidate existing session for the user.
   * @param params.sessionKey - session key to use for session creation (defaults to the default session key).
   * @returns A promise that resolves to a {@link BaseAuthResult}, which includes:
   *          - `sessionToken`: the signed JWT session token.
   * @throws {ZeroXKeyError} If the token key is unavailable or StampLogin fails.
   */
  loginWithOtp = async (
    params: LoginWithOtpParams,
  ): Promise<BaseAuthResult> => {
    const {
      verificationToken,
      publicKey: legacyPublicKey,
      expirationSeconds = DEFAULT_SESSION_EXPIRATION_IN_SECONDS,
      sessionProfileId,
      invalidateExisting,
      organizationId,
      sessionKey = SessionKey.DefaultSessionkey,
    } = params;

    let loginStamper: AttestedStamper | undefined;

    return withZeroXKeyErrorHandling(
      async () => {
        const token = decodeVerificationToken(verificationToken);
        const publicKey = token.public_key;
        if (!publicKey) {
          throw new ZeroXKeyError(
            "Verification token is missing a public key",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }
        if (legacyPublicKey && legacyPublicKey !== publicKey) {
          throw new ZeroXKeyError(
            "loginWithOtp publicKey must match the verification token key; use proxyOtpLoginV2 for A-to-B Session keys",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }
        if (
          !this.apiKeyStamper ||
          !(await this.apiKeyStamper.listKeyPairs()).includes(publicKey)
        ) {
          throw new ZeroXKeyError(
            "Verification token key is not available in local storage",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        let resolvedOrganizationId = organizationId;
        if (resolvedOrganizationId === undefined) {
          const { contact, verification_type: verificationType } = token;
          if (
            typeof contact !== "string" ||
            !contact.trim() ||
            (verificationType !== OtpType.Email &&
              verificationType !== OtpType.Sms)
          ) {
            throw new ZeroXKeyError(
              "Verification token is missing a valid contact selector",
              ZeroXKeyErrorCodes.INVALID_REQUEST,
            );
          }
          // Decoded claims select the lookup. Auth Proxy verifies the original
          // Token and its verified contact binding before returning an org.
          const account = await this.httpClient.proxyGetAccount({
            filterType: OtpTypeToFilterTypeMap[verificationType],
            filterValue: contact,
            verificationToken,
          });
          resolvedOrganizationId = account?.organizationId;
        }
        if (
          typeof resolvedOrganizationId !== "string" ||
          !resolvedOrganizationId.trim()
        ) {
          throw new ZeroXKeyError(
            "No verified organization found for OTP login",
            ZeroXKeyErrorCodes.ACCOUNT_FETCH_ERROR,
          );
        }

        // The shared stamper is mutable. Each login gets its own configured
        // stamper and HTTP client so concurrent tokens cannot cross-sign.
        loginStamper = new AttestedStamper(this.apiKeyStamper);
        loginStamper.configure({
          attestedIdentity: verificationToken,
          publicKey,
          scheme: AttestedScheme.P256_VERIFICATION_TOKEN,
        });
        const httpClient = new ZeroXKeySDKClientBase({
          ...this.httpClient.config,
          attestedStamper: loginStamper,
        });
        let session: string | undefined;
        try {
          const loginRes = await httpClient.stampLogin(
            {
              publicKey,
              expirationSeconds,
              ...(sessionProfileId !== undefined && { sessionProfileId }),
              ...(invalidateExisting !== undefined && { invalidateExisting }),
              organizationId: resolvedOrganizationId,
            },
            StamperType.Attested,
          );
          session = loginRes.session;
        } catch (error) {
          if (
            sessionProfileId !== undefined ||
            !httpClient.config.authProxyUrl ||
            !httpClient.config.authProxyConfigId ||
            !isAttestedLoginUnavailable(error)
          ) {
            throw error;
          }
          // otp_login_v2 takes the Session lifetime from the Auth Proxy
          // configuration, not expirationSeconds.
          const { message } = getClientSignatureMessageForLogin({
            verificationToken,
            sessionPublicKey: publicKey,
          });
          const signature = await this.apiKeyStamper?.sign(
            message,
            SignatureFormat.Raw,
            publicKey,
          );
          if (!signature) {
            throw new ZeroXKeyError(
              "Failed to sign client signature for OTP login",
              ZeroXKeyErrorCodes.INTERNAL_ERROR,
            );
          }
          const fallbackRes = await httpClient.proxyOtpLoginV2({
            verificationToken,
            publicKey,
            clientSignature: {
              message,
              publicKey,
              scheme: "CLIENT_SIGNATURE_SCHEME_API_P256",
              signature,
            },
            ...(invalidateExisting !== undefined && { invalidateExisting }),
            organizationId: resolvedOrganizationId,
          });
          session = fallbackRes?.session;
        }
        if (!session) {
          throw new ZeroXKeyError(
            "No session returned from OTP StampLogin",
            ZeroXKeyErrorCodes.OTP_LOGIN_ERROR,
          );
        }

        // The general storeSession helper prunes every key without a stored
        // Session. Another OTP login may still be using such a Token-bound key.
        await withZeroXKeyErrorHandling(
          async () =>
            this.commitAuthMutation(() =>
              this.storageManager.storeSession(session, sessionKey),
            ),
          {
            errorMessage: "Failed to store session",
            errorCode: ZeroXKeyErrorCodes.STORE_SESSION_ERROR,
          },
        );

        return {
          sessionToken: session,
        };
      },
      {
        errorMessage: "Failed to log in with OTP",
        errorCode: ZeroXKeyErrorCodes.OTP_LOGIN_ERROR,
      },
      {
        finallyFn: async () => {
          loginStamper?.clear();
        },
      },
    );
  };

  /**
   * Signs up a user using an OTP verification token.
   *
   * - This function signs up a user using the verification token received after OTP verification (from email or SMS).
   * - Creates a new sub-organization for the user with the provided parameters and associates the contact (email or phone) with the sub-organization.
   * - Uses the local API key already bound to the verification token.
   * - Stores the resulting session token under the specified session key, or the default session key if not provided.
   * - Handles both email and SMS OTP types, and supports additional sub-organization creation parameters.
   *
   * @param params.verificationToken - verification token received after OTP verification.
   * @param params.contact - contact information for the user (e.g., email address or phone number).
   * @param params.otpType - type of OTP being used (OtpType.Email or OtpType.Sms).
   * @param params.createSubOrgParams - parameters for creating a sub-organization (e.g., authenticators, user metadata).
   * @param params.invalidateExisting - flag to invalidate existing session for the user.
   * @param params.sessionKey - session key to use for session creation (defaults to the default session key).
   * @returns A promise that resolves to a {@link BaseAuthResult}, which includes:
   *          - `sessionToken`: the signed JWT session token.
   * @throws {ZeroXKeyError} If there is an error during the OTP sign-up process or session storage.
   */
  signUpWithOtp = async (
    params: SignUpWithOtpParams,
  ): Promise<BaseAuthResult> => {
    const {
      verificationToken,
      contact,
      otpType,
      createSubOrgParams,
      invalidateExisting,
      sessionKey,
      publicKey: legacyPublicKey,
      captchaToken,
    } = params;

    // build sign up body without client signature first
    const signUpBody = buildSignUpBody({
      createSubOrgParams: {
        ...createSubOrgParams,
        ...(otpType === OtpType.Email
          ? { userEmail: contact }
          : { userPhoneNumber: contact }),
        verificationToken,
      },
    });

    return withZeroXKeyErrorHandling(
      async () => {
        const captchaTarget = this.captureCaptchaTarget(
          captchaToken,
          ZeroXKeyErrorCodes.OTP_SIGNUP_ERROR,
        );
        const publicKey = decodeVerificationToken(verificationToken).public_key;
        if (!publicKey) {
          throw new ZeroXKeyError(
            "Verification token is missing a public key",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }
        if (legacyPublicKey && legacyPublicKey !== publicKey) {
          throw new ZeroXKeyError(
            "signUpWithOtp publicKey must match the verification token key; use proxyOtpLoginV2 for A-to-B Session keys",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }
        if (
          !this.apiKeyStamper ||
          !(await this.apiKeyStamper.listKeyPairs()).includes(publicKey)
        ) {
          throw new ZeroXKeyError(
            "Verification token key is not available in local storage",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }
        const { message, publicKey: clientSignaturePublicKey } =
          getClientSignatureMessageForSignup({
            verificationToken,
            ...(signUpBody.userEmail && { email: signUpBody.userEmail }),
            ...(signUpBody.userPhoneNumber && {
              phoneNumber: signUpBody.userPhoneNumber,
            }),
            apiKeys: signUpBody.apiKeys,
            authenticators: signUpBody.authenticators,
            oauthProviders: signUpBody.oauthProviders,
          });

        const signature = await this.apiKeyStamper?.sign(
          message,
          SignatureFormat.Raw,
          publicKey,
        );

        if (!signature) {
          throw new ZeroXKeyError(
            `Failed to sign client signature for OTP sign up`,
            ZeroXKeyErrorCodes.INTERNAL_ERROR,
          );
        }

        const clientSignature: v1ClientSignature = {
          message: message,
          publicKey: clientSignaturePublicKey,
          scheme: "CLIENT_SIGNATURE_SCHEME_API_P256",
          signature: signature,
        };

        captchaTarget?.assertUnchanged();
        const signupRes = await (
          captchaTarget?.client ?? this.httpClient
        ).proxySignupV2({ ...signUpBody, clientSignature }, captchaToken);
        captchaTarget?.assertUnchanged();

        if (!signupRes?.organizationId) {
          throw new ZeroXKeyError(
            "Auth proxy OTP signup returned no organization ID",
            ZeroXKeyErrorCodes.OTP_SIGNUP_ERROR,
          );
        }

        const otpRes = await this.loginWithOtp({
          verificationToken,
          publicKey,
          organizationId: signupRes.organizationId,
          ...(invalidateExisting && { invalidateExisting }),
          ...(sessionKey && { sessionKey }),
        });

        return {
          ...otpRes,
          appProofs: signupRes.appProofs,
        };
      },
      {
        errorCode: ZeroXKeyErrorCodes.OTP_SIGNUP_ERROR,
        errorMessage: "Failed to sign up with OTP",
      },
    );
  };

  /**
   * Completes the OTP authentication flow by verifying the OTP code and then either signing up or logging in the user.
   *
   * - This function first verifies the OTP code for the provided contact and OTP type.
   * - If the contact is not associated with an existing sub-organization, it will automatically create a new sub-organization and complete the sign-up flow.
   * - If the contact is already associated with a sub-organization, it will complete the login flow.
   * - Supports passing a custom public key for authentication, invalidating existing session, specifying a session key, and providing additional sub-organization creation parameters.
   * - Handles both email and SMS OTP types.
   *
   * @param params.otpId - ID of the OTP to complete (returned from `initOtp`).
   * @param params.otpCode - OTP code entered by the user.
   * @param params.contact - contact information for the user (e.g., email address or phone number).
   * @param params.otpType - type of OTP being completed (OtpType.Email or OtpType.Sms).
   * @param params.publicKey - public key to use for authentication. If not provided, a new key pair may be generated.
   * @param params.invalidateExisting - flag to invalidate existing sessions for the user.
   * @param params.sessionKey - session key to use for session creation (defaults to the default session key).
   * @param params.createSubOrgParams - parameters for sub-organization creation (e.g., authenticators, user metadata).
   * @returns A promise that resolves to an object containing:
   *          - `sessionToken`: the signed JWT session token.
   *          - `verificationToken`: the OTP verification token.
   *          - `action`: whether the flow resulted in a login or signup ({@link AuthAction}).
   * @throws {ZeroXKeyError} If there is an error during OTP verification, sign-up, or login.
   */
  completeOtp = async (
    params: CompleteOtpParams,
  ): Promise<
    BaseAuthResult & { verificationToken: string; action: AuthAction }
  > => {
    const captchaTarget = this.captureCaptchaTarget(
      params.captchaToken,
      ZeroXKeyErrorCodes.OTP_SIGNUP_ERROR,
    );
    const {
      otpId,
      otpCode,
      otpEncryptionTargetBundle,
      contact,
      otpType,
      publicKey = await this.apiKeyStamper?.createKeyPair(),
      invalidateExisting = false,
      sessionKey,
      createSubOrgParams,
      captchaToken,
    } = params;
    captchaTarget?.assertUnchanged();

    return withZeroXKeyErrorHandling(
      async () => {
        const { subOrganizationId, verificationToken } = await this.verifyOtp({
          otpId: otpId,
          otpCode: otpCode,
          otpEncryptionTargetBundle,
          contact: contact,
          otpType: otpType,
          publicKey: publicKey!,
        });
        captchaTarget?.assertUnchanged();

        if (!verificationToken) {
          throw new ZeroXKeyError(
            "No verification token returned from OTP verification",
            ZeroXKeyErrorCodes.VERIFY_OTP_ERROR,
          );
        }

        if (!subOrganizationId) {
          const signUpRes = await this.signUpWithOtp({
            verificationToken,
            contact,
            otpType,
            ...(createSubOrgParams && { createSubOrgParams }),
            ...(invalidateExisting && { invalidateExisting }),
            ...(sessionKey && { sessionKey }),
            publicKey: publicKey!,
            ...(captchaToken !== undefined && { captchaToken }),
          });

          return {
            ...signUpRes,
            verificationToken,
            action: AuthAction.SIGNUP,
          };
        } else {
          const loginRes = await this.loginWithOtp({
            verificationToken,
            publicKey: publicKey!,
            organizationId: subOrganizationId,
            ...(invalidateExisting && { invalidateExisting }),
            ...(sessionKey && { sessionKey }),
          });

          return {
            ...loginRes,
            verificationToken,
            action: AuthAction.LOGIN,
          };
        }
      },
      {
        errorMessage: "Failed to complete OTP process",
        errorCode: ZeroXKeyErrorCodes.OTP_COMPLETION_ERROR,
      },
    );
  };

  /**
   * Completes the OAuth authentication flow by either signing up or logging in the user, depending on whether a sub-organization already exists for the provided OIDC token.
   *
   * - This function first checks if there is an existing sub-organization associated with the OIDC token.
   * - If a sub-organization exists, it proceeds with the OAuth login flow.
   * - If no sub-organization exists, it creates a new sub-organization and completes the sign-up flow.
   * - Optionally accepts a custom OAuth provider name, session key, and additional sub-organization creation parameters.
   * - Handles session storage and management, and supports invalidating existing sessions if specified.
   *
   * @param params.oidcToken - OIDC token received after successful authentication with the OAuth provider.
   * @param params.publicKey - public key to use for authentication. Must be generated prior to calling this function, this is because the OIDC nonce has to be set to `sha256(publicKey)`.
   * @param params.providerName - name of the OAuth provider (defaults to a generated name with a timestamp).
   * @param params.createSubOrgParams - parameters for sub-organization creation (e.g., authenticators, user metadata).
   * @param params.invalidateExisting - flag to invalidate existing sessions for the user.
   * @param params.sessionKey - session key to use for session creation (defaults to the default session key).
   *
   * @returns A promise that resolves to an object containing:
   *          - `sessionToken`: the signed JWT session token.
   *          - `action`: whether the flow resulted in a login or signup ({@link AuthAction}).
   * @throws {ZeroXKeyError} If there is an error during the OAuth completion process, such as account lookup, sign-up, or login.
   */
  completeOauth = async (
    params: CompleteOauthParams,
    withSignupCaptcha?: SignupCaptchaGate<BaseAuthResult>,
  ): Promise<BaseAuthResult & { action: AuthAction }> => {
    const {
      oidcToken,
      publicKey,
      providerName,
      createSubOrgParams,
      invalidateExisting,
      sessionKey,
      expirationSeconds,
      sessionProfileId,
      captchaToken,
    } = params;

    if (withSignupCaptcha && captchaToken !== undefined) {
      throw new ZeroXKeyError(
        "Conflicting Captcha sources",
        ZeroXKeyErrorCodes.OAUTH_LOGIN_ERROR,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const captchaTarget = withSignupCaptcha
          ? this.captureSignupCaptchaTarget(
              ZeroXKeyErrorCodes.OAUTH_LOGIN_ERROR,
            )
          : this.captureCaptchaTarget(
              captchaToken,
              ZeroXKeyErrorCodes.OAUTH_LOGIN_ERROR,
            );
        const accountRes = await (
          captchaTarget?.client ?? this.httpClient
        ).proxyGetAccount({
          filterType: "OIDC_TOKEN",
          filterValue: oidcToken,
        });
        captchaTarget?.assertUnchanged();

        const subOrganizationId = accountOrganizationId(accountRes);

        if (subOrganizationId) {
          const loginRes = await this.loginWithOauth({
            oidcToken,
            publicKey,
            organizationId: subOrganizationId,
            ...(invalidateExisting && { invalidateExisting }),
            ...(sessionKey && { sessionKey }),
            ...(expirationSeconds && { expirationSeconds }),
            ...(sessionProfileId !== undefined && { sessionProfileId }),
          });

          return {
            ...loginRes,
            action: AuthAction.LOGIN,
          };
        } else {
          const signupParams: SignUpWithOauthParams = {
            oidcToken,
            publicKey,
            ...(providerName && {
              providerName,
            }),
            ...(createSubOrgParams && {
              createSubOrgParams,
            }),
            ...(invalidateExisting && { invalidateExisting }),
            ...(sessionKey && { sessionKey }),
            ...(expirationSeconds && { expirationSeconds }),
            ...(sessionProfileId !== undefined && { sessionProfileId }),
            ...(captchaToken !== undefined && { captchaToken }),
          };
          let signUpRes: BaseAuthResult;
          if (withSignupCaptcha) {
            let submitted = false;
            let signupPromise: Promise<BaseAuthResult> | undefined;
            const submitSignup = (token?: string) => {
              if (submitted) throw new Error("Signup already submitted");
              submitted = true;
              if (
                token !== undefined &&
                (typeof token !== "string" || !token.trim())
              ) {
                throw new Error("Captcha challenge returned no token");
              }
              captchaTarget?.assertUnchanged();
              signupPromise = this.signUpWithOauth({
                ...signupParams,
                ...(token !== undefined && { captchaToken: token }),
              });
              return signupPromise;
            };
            await withSignupCaptcha(submitSignup);
            if (!signupPromise) throw new Error("Signup was not submitted");
            signUpRes = await signupPromise;
          } else {
            signUpRes = await this.signUpWithOauth(signupParams);
          }
          captchaTarget?.assertUnchanged();

          return {
            ...signUpRes,
            action: AuthAction.SIGNUP,
          };
        }
      },
      {
        errorMessage: "Failed to complete OAuth process",
        errorCode: ZeroXKeyErrorCodes.OAUTH_LOGIN_ERROR,
      },
    );
  };

  /**
   * Logs in a user using OAuth authentication.
   *
   * - This function logs in a user using the provided OIDC token and public key.
   * - Signs StampLogin with the key bound to the OIDC token, so the user's MFA policies apply (see `onMfaRequired`).
   * - Falls back to the Auth Proxy login when the server does not accept attested logins, except when `sessionProfileId` is set.
   * - Optionally invalidates any existing sessions for the user if `invalidateExisting` is set to true.
   * - Stores the resulting session token under the specified session key, or the default session key if not provided.
   * - Retains the caller-supplied public key if login fails; its lifecycle remains the caller's responsibility.
   *
   * @param params.oidcToken - OIDC token received after successful authentication with the OAuth provider.
   * @param params.publicKey - The public key bound to the login session. This key is required because it is directly
   *                           tied to the nonce used during OIDC token generation and must match the value
   *                           encoded in the token.
   * @param params.organizationId - organization to log in to (defaults to the one linked to the OIDC token).
   * @param params.invalidateExisting - flag to invalidate existing sessions for the user.
   * @param params.sessionKey - session key to use for session creation (defaults to the default session key).
   * @param params.expirationSeconds - session lifetime in seconds (defaults to 900). The Auth Proxy fallback uses the lifetime configured there instead.
   * @param params.sessionProfileId - optional Session Profile ID that limits what the session can do.
   * @returns A promise that resolves to a {@link BaseAuthResult}, which includes:
   *          - `sessionToken`: the signed JWT session token.
   * @throws {ZeroXKeyError} If there is an error during the OAuth login process.
   */
  loginWithOauth = async (
    params: LoginWithOauthParams,
  ): Promise<BaseAuthResult> => {
    const {
      oidcToken,
      publicKey,
      organizationId,
      invalidateExisting = false,
      sessionKey = SessionKey.DefaultSessionkey,
      expirationSeconds = DEFAULT_SESSION_EXPIRATION_IN_SECONDS,
      sessionProfileId,
    } = params;

    let loginStamper: AttestedStamper | undefined;

    return withZeroXKeyErrorHandling(
      async () => {
        if (!publicKey) {
          throw new ZeroXKeyError(
            "Public key must be provided to log in with OAuth. Please create a key pair first.",
            ZeroXKeyErrorCodes.MISSING_PARAMS,
          );
        }

        // Fixed for the whole login: the client may be pointed at another
        // organization while this one waits.
        const { httpClient: baseClient, apiKeyStamper } = this;
        if (
          !apiKeyStamper ||
          !(await apiKeyStamper.listKeyPairs()).includes(publicKey)
        ) {
          throw new ZeroXKeyError(
            "OAuth public key is not available in local storage",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        // StampLogin has to name the user's organization.
        const resolvedOrganizationId =
          organizationId ||
          accountOrganizationId(
            await baseClient.proxyGetAccount({
              filterType: "OIDC_TOKEN",
              filterValue: oidcToken,
            }),
          );
        if (!resolvedOrganizationId) {
          throw new ZeroXKeyError(
            "No organization found for OAuth login",
            ZeroXKeyErrorCodes.ACCOUNT_FETCH_ERROR,
          );
        }

        // Its own stamper and HTTP client, so concurrent logins cannot
        // cross-sign.
        loginStamper = new AttestedStamper(apiKeyStamper);
        loginStamper.configure({
          attestedIdentity: oidcToken,
          publicKey,
          scheme: AttestedScheme.P256_OIDC,
        });
        const httpClient = new ZeroXKeySDKClientBase({
          ...baseClient.config,
          attestedStamper: loginStamper,
        });
        let session: string | undefined;
        try {
          const loginRes = await httpClient.stampLogin(
            {
              publicKey,
              expirationSeconds,
              invalidateExisting,
              ...(sessionProfileId !== undefined && { sessionProfileId }),
              organizationId: resolvedOrganizationId,
            },
            StamperType.Attested,
          );
          session = loginRes.session;
        } catch (error) {
          // The Auth Proxy cannot apply a session profile. Falling back would
          // return a session without the requested limits.
          if (
            sessionProfileId !== undefined ||
            !httpClient.config.authProxyUrl ||
            !httpClient.config.authProxyConfigId ||
            !isAttestedLoginUnavailable(error)
          ) {
            throw error;
          }
          // oauth_login takes the Session lifetime from the Auth Proxy
          // configuration, not expirationSeconds.
          const fallbackRes = await httpClient.proxyOAuthLogin({
            oidcToken,
            publicKey,
            invalidateExisting,
            organizationId: resolvedOrganizationId,
          });
          session = fallbackRes?.session;
        }

        if (!session) {
          throw new ZeroXKeyError(
            "No session returned from oauth login",
            ZeroXKeyErrorCodes.OAUTH_LOGIN_ERROR,
          );
        }

        await this.storeSession({
          sessionToken: session,
          sessionKey,
        });

        return { sessionToken: session };
      },
      {
        errorMessage: "Failed to complete OAuth login",
        errorCode: ZeroXKeyErrorCodes.OAUTH_LOGIN_ERROR,
        customErrorsByMessages: {
          "OAUTH disallowed": {
            message:
              "OAuth is disabled on the dashboard for this organization.",
            code: ZeroXKeyErrorCodes.AUTH_METHOD_NOT_ENABLED,
          },
        },
      },
      {
        finallyFn: async () => {
          loginStamper?.clear();
        },
      },
    );
  };

  /**
   * Signs up a user using OAuth authentication.
   *
   * - This function creates a new sub-organization for the user using the provided OIDC token, public key, and provider name.
   * - Handles the full OAuth sign-up flow, including sub-organization creation and session management.
   * - Optionally accepts additional sub-organization creation parameters and a custom session key.
   * - After successful sign-up, automatically logs in the user and returns a signed JWT session token.
   *
   * @param params.oidcToken - OIDC token received after successful authentication with the OAuth provider.
   * @param params.publicKey - public key to associate with the new sub-organization.
   * @param params.providerName - name of the OAuth provider (e.g., "Google", "Apple").
   * @param params.createSubOrgParams - parameters for sub-organization creation (e.g., authenticators, user metadata).
   * @param params.sessionKey - session key to use for session creation (defaults to the default session key).
   * @returns A promise that resolves to a {@link BaseAuthResult}, which includes:
   *          - `sessionToken`: the signed JWT session token.
   * @throws {ZeroXKeyError} If there is an error during the OAuth sign-up or login process.
   */
  signUpWithOauth = async (
    params: SignUpWithOauthParams,
  ): Promise<BaseAuthResult> => {
    const {
      oidcToken,
      publicKey,
      providerName = "OpenID Connect Provider" + " " + Date.now(),
      createSubOrgParams,
      sessionKey,
      expirationSeconds,
      sessionProfileId,
      captchaToken,
    } = params;

    return withZeroXKeyErrorHandling(
      async () => {
        const captchaTarget = this.captureCaptchaTarget(
          captchaToken,
          ZeroXKeyErrorCodes.OAUTH_SIGNUP_ERROR,
        );
        const signUpBody = buildSignUpBody({
          createSubOrgParams: {
            ...createSubOrgParams,
            oauthProviders: [
              {
                providerName,
                oidcToken,
              },
            ],
          },
        });

        const signupRes = await (
          captchaTarget?.client ?? this.httpClient
        ).proxySignup(signUpBody, captchaToken);
        captchaTarget?.assertUnchanged();

        if (!signupRes) {
          throw new ZeroXKeyError(
            `Auth proxy OAuth signup failed`,
            ZeroXKeyErrorCodes.OAUTH_SIGNUP_ERROR,
          );
        }

        const oauthRes = await this.loginWithOauth({
          oidcToken,
          publicKey: publicKey!,
          ...(signupRes.organizationId && {
            organizationId: signupRes.organizationId,
          }),
          ...(sessionKey && { sessionKey }),
          ...(expirationSeconds && { expirationSeconds }),
          ...(sessionProfileId !== undefined && { sessionProfileId }),
        });

        return {
          ...oauthRes,
          appProofs: signupRes.appProofs,
        };
      },
      {
        errorMessage: "Failed to sign up with OAuth",
        errorCode: ZeroXKeyErrorCodes.OAUTH_SIGNUP_ERROR,
      },
    );
  };

  /**
   * Fetches all wallets for the current user, including both embedded and connected wallets.
   *
   * - Retrieves all wallets associated with the organizationId from the current active session.
   * - For each embedded wallet, automatically fetches and attaches all associated wallet accounts.
   * - For connected wallets (e.g., browser extensions or external providers), groups providers by wallet name and attaches all connected accounts.
   * - Returns both embedded and connected wallets in a single array, each with their respective accounts populated.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.walletProviders - array of wallet providers to use for fetching wallets.
   * @param params.organizationId - organization ID to target (defaults to the session's organization ID).
   * @param params.userId - user ID to target (defaults to the session's user ID).
   * @param params.connectedOnly - if true, fetches only connected wallets; if false or undefined, fetches both embedded and connected wallets.
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to an array of `Wallet` objects.
   * @throws {ZeroXKeyError} If no active session is found or if there is an error fetching wallets.
   */
  fetchWallets = async (params?: FetchWalletsParams): Promise<Wallet[]> => {
    const {
      walletProviders,
      organizationId: organizationIdFromParams,
      userId: userIdFromParams,
      connectedOnly,
      stampWith = this.config.defaultStamperType,
    } = params || {};
    const session = await this.storageManager.getActiveSession();
    if (!session && !connectedOnly) {
      throw new ZeroXKeyError(
        "No active session found. Fetching embedded wallets requires a valid session. If you only need connected wallets, set the 'connectedOnly' parameter to true.",
        ZeroXKeyErrorCodes.NO_SESSION_FOUND,
      );
    }

    // if `connectedOnly` is true, we need to make sure the walletManager is initialized
    // or else we can't fetch connected wallets, and we throw an error
    if (connectedOnly && !this.walletManager?.connector) {
      throw new ZeroXKeyError(
        "Wallet connector is not initialized",
        ZeroXKeyErrorCodes.WALLET_MANAGER_COMPONENT_NOT_INITIALIZED,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        let embedded: EmbeddedWallet[] = [];

        const organizationId =
          organizationIdFromParams || session?.organizationId;
        const userId = userIdFromParams || session?.userId;

        // we start fetching user early if we have the required params (needed for connected wallets)
        // this runs in parallel with the embedded wallet fetching below
        let userPromise:
          | Promise<{ ethereum: string[]; solana: string[] }>
          | undefined;
        if (organizationId && userId && this.walletManager?.connector) {
          const signedUserRequest = await this.httpClient.stampGetUser(
            {
              userId,
              organizationId,
            },
            stampWith,
          );
          if (!signedUserRequest) {
            throw new ZeroXKeyError(
              "Failed to stamp user request",
              ZeroXKeyErrorCodes.INVALID_REQUEST,
            );
          }
          userPromise = this.httpClient
            .sendSignedRequest<TGetUserResponse>(signedUserRequest)
            .then((response) => getAuthenticatorAddresses(response.user));
        }

        // if connectedOnly is true, we skip fetching embedded wallets
        if (!connectedOnly) {
          if (!organizationId) {
            throw new ZeroXKeyError(
              "No organization ID provided and no active session found. Please log in first or pass in an organization ID.",
              ZeroXKeyErrorCodes.INVALID_REQUEST,
            );
          }

          if (!userId) {
            throw new ZeroXKeyError(
              "No user ID provided and no active session found. Please log in first or pass in a user ID.",
              ZeroXKeyErrorCodes.INVALID_REQUEST,
            );
          }

          // we stamp the wallet request first
          // this is done to avoid concurrent passkey prompts
          const signedWalletsRequest = await this.httpClient.stampGetWallets(
            {
              organizationId,
            },
            stampWith,
          );

          if (!signedWalletsRequest) {
            throw new ZeroXKeyError(
              "Failed to stamp wallet request",
              ZeroXKeyErrorCodes.INVALID_REQUEST,
            );
          }

          const [accounts, walletsRes] = await Promise.all([
            fetchAllWalletAccountsWithCursor(
              this.httpClient,
              organizationId,
              stampWith,
            ),
            this.httpClient.sendSignedRequest<TGetWalletsResponse>(
              signedWalletsRequest,
            ),
          ]);

          // create a map of walletId to EmbeddedWallet for easy lookup
          const walletMap: Map<string, EmbeddedWallet> = new Map(
            walletsRes.wallets.map((wallet) => [
              wallet.walletId,
              {
                ...wallet,
                source: WalletSource.Embedded,
                accounts: [],
              },
            ]),
          );
          // map the accounts to their respective wallets
          embedded = mapAccountsToWallet(accounts, walletMap);
        }

        // if wallet connecting is disabled we return only embedded wallets
        // this will never be hit if `connectedOnly` is true because of the check above
        if (!this.walletManager?.connector) return embedded;

        const providers =
          walletProviders ?? (await this.fetchWalletProviders());

        const groupedProviders = new Map<string, WalletProvider[]>();
        for (const provider of providers) {
          // connected wallets don't all have some uuid we can use for the walletId
          // so what we do is we use a normalized version of the name for the wallet, like "metamask" or "phantom-wallet"
          const walletId =
            provider.info?.name?.toLowerCase().replace(/\s+/g, "-") ||
            "unknown";
          const group = groupedProviders.get(walletId) || [];
          group.push(provider);
          groupedProviders.set(walletId, group);
        }

        // we fetch user once for all connected wallets to avoid duplicate `fetchUser` calls
        // this is only done if we have `organizationId` and `userId`
        // Note: this was started earlier in parallel with embedded wallet fetching for performance
        let authenticatorAddresses:
          | { ethereum: string[]; solana: string[] }
          | undefined;
        if (userPromise) {
          authenticatorAddresses = await userPromise;
        }

        // has to be done in a for of loop so we can await each fetchWalletAccounts call individually
        // otherwise await Promise.all would cause them all to fire at once breaking passkey only set ups
        // (multiple wallet fetches at once causing "OperationError: A request is already pending.")
        let connected: ConnectedWallet[] = [];
        for (const [walletId, grouped] of groupedProviders.entries()) {
          const timestamp = toExternalTimestamp();

          const wallet: Wallet = {
            source: WalletSource.Connected,
            walletId,
            walletName: grouped[0]?.info?.name ?? "Unknown",
            createdAt: timestamp,
            updatedAt: timestamp,
            exported: false,
            imported: false,
            accounts: [],
          };

          const accounts = await this.fetchWalletAccounts({
            wallet,
            walletProviders: grouped,
            ...(stampWith !== undefined && { stampWith }),
            ...(organizationIdFromParams !== undefined && {
              organizationId: organizationIdFromParams,
            }),
            ...(userIdFromParams !== undefined && { userId: userIdFromParams }),
            ...(authenticatorAddresses && { authenticatorAddresses }),
          });

          wallet.accounts = accounts;
          if (wallet.accounts.length > 0) {
            connected.push(wallet);
          }
        }

        return [...embedded, ...connected];
      },
      {
        errorMessage: "Failed to fetch wallets",
        errorCode: ZeroXKeyErrorCodes.FETCH_WALLETS_ERROR,
      },
    );
  };

  /**
   * Fetches all accounts for a specific wallet, including both embedded and connected wallet accounts.
   *
   * - For embedded wallets, retrieves accounts from the 0xkey API, supporting pagination (defaults to the first page with a limit of 100 accounts).
   * - For connected wallets (e.g., browser extensions or external providers), constructs account objects for each connected address from the provided or discovered wallet providers.
   * - Automatically determines the account type and populates relevant fields such as address, curve, and signing capability.
   * - Optionally allows filtering by a specific set of wallet providers and supports custom pagination options.
   * - Supports stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.wallet - wallet for which to fetch accounts.
   * @param params.walletProviders - list of wallet providers to filter by (used for connected wallets).
   * @param params.paginationOptions - pagination options for embedded wallets.
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @param params.organizationId - organization ID to target (defaults to the session's organization ID).
   * @param params.userId - user ID to target (defaults to the session's user ID).
   * @param params.authenticatorAddresses - optional authenticator addresses to avoid redundant user fetches (this is used for connected wallets to determine if a connected wallet is an authenticator)
   *
   * @returns A promise that resolves to an array of `v1WalletAccount` objects.
   * @throws {ZeroXKeyError} If no active session is found or if there is an error fetching wallet accounts.
   */
  fetchWalletAccounts = async (
    params: FetchWalletAccountsParams,
  ): Promise<WalletAccount[]> => {
    const {
      wallet,
      stampWith = this.config.defaultStamperType,
      walletProviders,
      paginationOptions,
    } = params;
    const session = await this.storageManager.getActiveSession();

    const organizationId = params?.organizationId || session?.organizationId;
    const userId = params?.userId || session?.userId;

    return withZeroXKeyErrorHandling(
      async () => {
        // this is an embedded wallet so we fetch accounts from 0xkey
        if (wallet.source === WalletSource.Embedded) {
          const embedded: EmbeddedWalletAccount[] = [];

          if (!organizationId) {
            throw new ZeroXKeyError(
              "No organization ID provided and no active session found. Please log in first or pass in an organization ID.",
              ZeroXKeyErrorCodes.INVALID_REQUEST,
            );
          }

          if (!userId) {
            throw new ZeroXKeyError(
              "No user ID provided and no active session found. Please log in first or pass in a user ID.",
              ZeroXKeyErrorCodes.INVALID_REQUEST,
            );
          }

          const res = await this.httpClient.getWalletAccounts(
            {
              walletId: wallet.walletId,
              organizationId,
              paginationOptions: paginationOptions || { limit: "100" },
            },
            stampWith,
          );

          if (!res || !res.accounts) {
            throw new ZeroXKeyError(
              "No wallet accounts found in the response",
              ZeroXKeyErrorCodes.BAD_RESPONSE,
            );
          }

          for (const account of res.accounts) {
            embedded.push({
              ...account,
              source: WalletSource.Embedded,
            });
          }

          return embedded;
        }

        // this is an external wallet so we fetch accounts from the connected wallet provider

        // if wallet connecting is disabled we return only embedded wallets
        // we should never reach this point if wallet connecting is disabled
        if (!this.walletManager?.connector) return [];

        const connected: ConnectedWalletAccount[] = [];

        const providers =
          walletProviders ?? (await this.fetchWalletProviders());

        // Context: connected wallets don't all have some uuid we can use for the walletId so what
        //          we do is we use a normalized version of the name for the wallet, like "metamask"
        //          or "phantom-wallet"
        //
        // when fetching accounts, we select all providers with this normalized walletId.
        // A single wallet can map to multiple providers if it supports multiple chains
        // (e.g. MetaMask for Ethereum and MetaMask for Solana)
        const matching = providers.filter(
          (p) =>
            p.info?.name?.toLowerCase().replace(/\s+/g, "-") ===
              wallet.walletId && p.connectedAddresses.length > 0,
        );

        const sign = this.walletManager!.connector!.sign.bind(
          this.walletManager!.connector,
        );

        let ethereumAddresses: string[] = [];
        let solanaAddresses: string[] = [];

        if (params.authenticatorAddresses) {
          ({ ethereum: ethereumAddresses, solana: solanaAddresses } =
            params.authenticatorAddresses);
        } else if (organizationId && userId) {
          // we only fetch the user if authenticator addresses aren't provided and we have the organizationId and userId
          // if not, then that means `isAuthenticator` will always be false
          const user = await this.fetchUser({
            userId,
            organizationId,
            stampWith,
          });

          ({ ethereum: ethereumAddresses, solana: solanaAddresses } =
            getAuthenticatorAddresses(user));
        }

        for (const provider of matching) {
          const timestamp = toExternalTimestamp();

          for (const address of provider.connectedAddresses) {
            if (isEthereumProvider(provider)) {
              const evmAccount: ConnectedEthereumWalletAccount = {
                walletAccountId: `${wallet.walletId}-${provider.interfaceType}-${address}`,
                organizationId: organizationId ?? "",
                walletId: wallet.walletId,
                pathFormat: "PATH_FORMAT_BIP32",
                path: WalletSource.Connected,
                source: WalletSource.Connected,
                address,
                createdAt: timestamp,
                updatedAt: timestamp,

                // ethereum specific
                curve: Curve.SECP256K1,
                addressFormat: "ADDRESS_FORMAT_ETHEREUM",
                chainInfo: provider.chainInfo,
                isAuthenticator: ethereumAddresses.includes(
                  address.toLowerCase(),
                ),
                signMessage: (msg: string) =>
                  sign(msg, provider, SignIntent.SignMessage),
                signAndSendTransaction: (tx: string) =>
                  sign(tx, provider, SignIntent.SignAndSendTransaction),
              };

              connected.push(evmAccount);
              continue;
            }

            if (isSolanaProvider(provider)) {
              const solAccount: ConnectedSolanaWalletAccount = {
                walletAccountId: `${wallet.walletId}-${provider.interfaceType}-${address}`,
                organizationId: organizationId ?? "",
                walletId: wallet.walletId,
                pathFormat: "PATH_FORMAT_BIP32",
                path: WalletSource.Connected,
                source: WalletSource.Connected,
                address,
                createdAt: timestamp,
                updatedAt: timestamp,

                // solana specific
                publicKey: address,
                curve: Curve.ED25519,
                addressFormat: "ADDRESS_FORMAT_SOLANA",
                chainInfo: provider.chainInfo,
                isAuthenticator: solanaAddresses.includes(address),
                signMessage: (msg: string) =>
                  sign(msg, provider, SignIntent.SignMessage),
                signTransaction: (tx: string) =>
                  sign(tx, provider, SignIntent.SignTransaction),
              };

              connected.push(solAccount);
              continue;
            }

            throw new Error(
              `Unsupported wallet chain: ${provider.chainInfo}. Supported chains are Ethereum and Solana.`,
            );
          }
        }

        return connected;
      },
      {
        errorMessage: "Failed to fetch wallet accounts",
        errorCode: ZeroXKeyErrorCodes.FETCH_WALLET_ACCOUNTS_ERROR,
      },
    );
  };

  /**
   * Fetches all private keys for the current user.
   *
   * - Retrieves private keys from the 0xkey API.
   * - Supports stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @param params.organizationId - organization ID to target (defaults to the session's organization ID).
   * @returns A promise that resolves to an array of `v1PrivateKey` objects.
   * @throws {ZeroXKeyError} If no active session is found or if there is an error fetching private keys.
   */
  fetchPrivateKeys = async (
    params?: FetchPrivateKeysParams,
  ): Promise<v1PrivateKey[]> => {
    const { stampWith = this.config.defaultStamperType } = params || {};
    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = params?.organizationId || session?.organizationId;

    if (!organizationId) {
      throw new ZeroXKeyError(
        "No organization ID provided and no active session found. Please log in first or pass in an organization ID.",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const res = await this.httpClient.getPrivateKeys(
          { organizationId },
          stampWith,
        );

        if (!res) {
          throw new ZeroXKeyError(
            "Failed to fetch private keys",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }

        return res.privateKeys;
      },
      {
        errorMessage: "Failed to fetch private keys",
        errorCode: ZeroXKeyErrorCodes.FETCH_PRIVATE_KEYS_ERROR,
      },
    );
  };

  /**
   * Signs a message using the specified wallet account.
   *
   * Behavior differs depending on the wallet type:
   *
   * - **Connected wallets**
   *   - Delegates signing to the wallet provider’s native signing method.
   *   - *Ethereum*: signatures always follow [EIP-191](https://eips.ethereum.org/EIPS/eip-191).
   *     - The wallet automatically prefixes messages with
   *       `"\x19Ethereum Signed Message:\n" + message length` before signing.
   *     - As a result, these signatures cannot be used as raw transaction signatures or broadcast on-chain.
   *     - `addEthereumPrefix` must be `true`; if it is omitted or `false`, an error is thrown because connected Ethereum wallets always prefix.
   *   - *Other chains*: follows the native connected wallet behavior.
   *
   * - **Embedded wallets**
   *   - Uses the 0xkey API to sign the message directly.
   *   - Supports optional `addEthereumPrefix` (Ethereum accounts only):
   *     - If omitted or `false` (the default), the raw UTF-8 message is hashed and signed without any prefix.
   *       The result does **not** verify with `personal_sign`, `ethers.verifyMessage`, or viem's `verifyMessage`.
   *     - If `true`, the message is prefixed with `"\x19Ethereum Signed Message:\n" + byte length` (EIP-191)
   *       before signing. Pass `true` whenever the signature must be EIP-191 / `personal_sign` compatible.
   *   - Ignored for non-Ethereum address formats.
   *
   * Additional details:
   * - Automatically handles encoding and hashing based on the wallet account’s address format,
   *   unless explicitly overridden.
   * - Optionally allows stamping with a specific stamper
   *   (`StamperType.Passkey`, `StamperType.ApiKey`, or `StamperType.Wallet`).
   *
   * @param params.message - plaintext (UTF-8) message to sign.
   * @param params.walletAccount - wallet account to use for signing.
   * @param params.encoding - override for payload encoding (defaults to the encoding appropriate for the address format).
   * @param params.hashFunction - override for hash function (defaults to the function appropriate for the address format).
   * @param params.stampWith - optional stamper for the signing request.
   * @param params.addEthereumPrefix - whether to prefix the message with Ethereum’s
   *   `"\x19Ethereum Signed Message:\n"` string (EIP-191). Default: no prefix. Set to `true` for
   *   `personal_sign` / `verifyMessage` compatibility; required for connected Ethereum wallets.
   * @param params.organizationId - organization ID to target (defaults to the session's organization ID).
   *
   * @returns A promise that resolves to a `v1SignRawPayloadResult` containing the signature and metadata.
   * @throws {ZeroXKeyError} If signing fails, the wallet type does not support message signing, or the response is invalid.
   */
  signMessage = async (
    params: SignMessageParams,
  ): Promise<v1SignRawPayloadResult> => {
    const {
      message,
      walletAccount,
      stampWith = this.config.defaultStamperType,
      addEthereumPrefix,
      organizationId,
    } = params;

    const hashFunction =
      params.hashFunction || getHashFunction(walletAccount.addressFormat);
    const payloadEncoding =
      params.encoding || getEncodingType(walletAccount.addressFormat);

    return withZeroXKeyErrorHandling(
      async () => {
        const isEthereum =
          walletAccount.addressFormat === "ADDRESS_FORMAT_ETHEREUM";

        if (walletAccount.source === WalletSource.Connected) {
          // this is a connected wallet

          if (!addEthereumPrefix && isEthereum) {
            throw new ZeroXKeyError(
              "Connected Ethereum wallets automatically prefix messages. Use `addEthereumPrefix: true`.",
              ZeroXKeyErrorCodes.SIGN_MESSAGE_ERROR,
            );
          }

          let encodedMessage = message;
          if (isEthereum) {
            const msgBytes = toUtf8Bytes(message);
            encodedMessage = getEncodedMessage(payloadEncoding, msgBytes);
          }

          const sigHex = await walletAccount.signMessage(encodedMessage);
          return splitSignature(sigHex, walletAccount.addressFormat);
        }

        // this is an embedded wallet
        let msgBytes = toUtf8Bytes(message);

        if (addEthereumPrefix && isEthereum) {
          const prefix = `\x19Ethereum Signed Message:\n${msgBytes.length}`;
          const prefixBytes = toUtf8Bytes(prefix);

          const combined = new Uint8Array(prefixBytes.length + msgBytes.length);
          combined.set(prefixBytes, 0);
          combined.set(msgBytes, prefixBytes.length);

          msgBytes = combined;
        }

        const encodedMessage = getEncodedMessage(payloadEncoding, msgBytes);

        const response = await this.httpClient.signRawPayload(
          {
            signWith: walletAccount.address,
            payload: encodedMessage,
            encoding: payloadEncoding,
            hashFunction,
            ...(organizationId && { organizationId }),
          },
          stampWith,
        );

        if (response.activity.failure) {
          throw new ZeroXKeyError(
            "Failed to sign message, no signed payload returned",
            ZeroXKeyErrorCodes.SIGN_MESSAGE_ERROR,
          );
        }

        return response.activity.result
          .signRawPayloadResult as v1SignRawPayloadResult;
      },
      {
        errorMessage: "Failed to sign message",
        errorCode: ZeroXKeyErrorCodes.SIGN_MESSAGE_ERROR,
      },
    );
  };

  /**
   * Signs a transaction using the specified wallet account.
   *
   * Behavior differs depending on the type of wallet:
   *
   * - **Connected wallets**
   *   - Ethereum: does not support raw transaction signing. Calling this function will throw an error instructing you to use `signAndSendTransaction` instead.
   *   - Solana: supports raw transaction signing via the connected wallet provider.
   *   - Other chains: not supported; will throw an error.
   *
   * - **Embedded wallets**
   *   - Delegates signing to the 0xkey API, which returns the signed transaction.
   *   - Supports all 0xkey-supported transaction types (e.g., Ethereum/EVM, Solana, Tron).
   *   - BSC and other EVM-compatible chains use `TRANSACTION_TYPE_ETHEREUM`; the chain is identified by the unsigned transaction's `chainId`.
   *   - Optionally allows stamping with a specific stamper (`StamperType.Passkey`, `StamperType.ApiKey`, or `StamperType.Wallet`).
   *   - Note: For embedded Ethereum wallets, the returned signature doesn’t include the `0x` prefix. You should add `0x` before
   *     broadcasting if it’s missing. It’s a good idea to check whether the signature already starts with `0x` before adding it,
   *     since we plan to include the prefix by default in a future breaking change.
   *
   * @param params.walletAccount - wallet account to use for signing.
   * @param params.unsignedTransaction - unsigned transaction data as a serialized
   *   string in the canonical encoding for the given `transactionType`.
   * @param params.transactionType - type of transaction (e.g., "TRANSACTION_TYPE_ETHEREUM", "TRANSACTION_TYPE_SOLANA", "TRANSACTION_TYPE_TRON"). Use "TRANSACTION_TYPE_ETHEREUM" for BSC.
   * @param params.stampWith - stamper to use for signing (`StamperType.Passkey`, `StamperType.ApiKey`, or `StamperType.Wallet`).
   * @param params.organizationId - organization ID to target (defaults to the session's organization ID).
   * @returns A promise that resolves to the signed transaction string.
   * @throws {ZeroXKeyError} If the wallet type is unsupported, signing fails, or the response is invalid.
   */
  signTransaction = async (params: SignTransactionParams): Promise<string> => {
    const {
      walletAccount,
      unsignedTransaction,
      transactionType,
      stampWith = this.config.defaultStamperType,
      organizationId,
    } = params;

    return withZeroXKeyErrorHandling(
      async () => {
        if (walletAccount.source === WalletSource.Connected) {
          switch (walletAccount.chainInfo.namespace) {
            case Chain.Ethereum:
              throw new ZeroXKeyError(
                "Ethereum connected wallets do not support raw transaction signing. Use signAndSendTransaction instead.",
                ZeroXKeyErrorCodes.INVALID_REQUEST,
              );

            case Chain.Solana:
              // not sure why typescript isn't inferring the type here
              // if namespace is Chain.Solana, then it must be a ConnectedSolanaWalletAccount
              return (
                walletAccount as ConnectedSolanaWalletAccount
              ).signTransaction(unsignedTransaction);

            default:
              throw new ZeroXKeyError(
                "Unsupported connected wallet type.",
                ZeroXKeyErrorCodes.INVALID_REQUEST,
              );
          }
        }

        // this is an embedded wallet account
        const signTransaction = await this.httpClient.signTransaction(
          {
            signWith: walletAccount.address,
            unsignedTransaction,
            type: transactionType,
            ...(organizationId && { organizationId }),
          },
          stampWith,
        );

        // TODO (breaking change): eventually we should append a `0x` prefix for ethereum signatures here
        // then we should remove the note in the comment header
        return signTransaction.signedTransaction;
      },
      {
        errorMessage: "Failed to sign transaction",
        errorCode: ZeroXKeyErrorCodes.SIGN_TRANSACTION_ERROR,
      },
    );
  };

  /**
   * Signs and broadcasts a transaction using the specified wallet account.
   *
   * Behavior differs depending on the type of wallet:
   *
   * - **Connected wallets**
   *   - *Ethereum*: delegates to the wallet’s native `signAndSendTransaction` method.
   *     - Does **not** require an `rpcUrl` (the wallet handles broadcasting).
   *   - *Solana*: signs the transaction locally with the connected wallet, but requires an `rpcUrl` to broadcast it.
   *   - Other chains: not supported; will throw an error.
   *
   * - **Embedded wallets**
   *   - Signs the transaction using the 0xkey API.
   *   - Requires an `rpcUrl` to broadcast the signed transaction, since 0xkey does not broadcast directly.
   *   - Broadcasts the transaction using a JSON-RPC client and returns the resulting transaction hash/signature.
   *   - Optionally allows stamping with a specific stamper (`StamperType.Passkey`, `StamperType.ApiKey`, or `StamperType.Wallet`).
   *
   * @param params.walletAccount - wallet account to use for signing and broadcasting.
   * @param params.unsignedTransaction - unsigned transaction data as a serialized
   *   string in the canonical encoding for the given `transactionType`.
   * @param params.transactionType - type of transaction (e.g., `"TRANSACTION_TYPE_SOLANA"`, `"TRANSACTION_TYPE_ETHEREUM"`).
   * @param params.rpcUrl - JSON-RPC endpoint used for broadcasting (required for Solana connected wallets and all embedded wallets).
   * @param params.stampWith - optional stamper to use when signing (`StamperType.Passkey`, `StamperType.ApiKey`, or `StamperType.Wallet`).
   * @param params.organizationId - **Only for 0xkey embedded wallets**: organization ID to target (defaults to the session's organization ID).
   * @returns A promise that resolves to a transaction signature or hash.
   * @throws {ZeroXKeyError} If the wallet type is unsupported, or if signing/broadcasting fails.
   */
  signAndSendTransaction = async (
    params: SignAndSendTransactionParams,
  ): Promise<string> => {
    const {
      walletAccount,
      unsignedTransaction,
      transactionType,
      rpcUrl,
      stampWith = this.config.defaultStamperType,
      organizationId,
    } = params;

    return withZeroXKeyErrorHandling(
      async () => {
        if (walletAccount.source === WalletSource.Connected) {
          // this is a connected wallet account
          switch (walletAccount.chainInfo.namespace) {
            case Chain.Ethereum:
              // not sure why typescript isn't inferring the type here
              // if namespace is Chain.Ethereum, then it must be a ConnectedEthereumWalletAccount
              return await (
                walletAccount as ConnectedEthereumWalletAccount
              ).signAndSendTransaction(unsignedTransaction);

            case Chain.Solana:
              if (!rpcUrl) {
                throw new ZeroXKeyError(
                  "Missing rpcUrl: connected Solana wallets require an RPC URL to broadcast transactions.",
                  ZeroXKeyErrorCodes.SIGN_AND_SEND_TRANSACTION_ERROR,
                );
              }
              // not sure why typescript isn't inferring the type here
              // if namespace is Chain.Solana, then it must be a ConnectedSolanaWalletAccount
              const signature = await (
                walletAccount as ConnectedSolanaWalletAccount
              ).signTransaction(unsignedTransaction);
              return await broadcastTransaction({
                signedTransaction: signature,
                rpcUrl,
                transactionType,
              });

            default:
              throw new ZeroXKeyError(
                "Connected wallets do not support signAndSendTransaction for this transaction type.",
                ZeroXKeyErrorCodes.SIGN_AND_SEND_TRANSACTION_ERROR,
              );
          }
        }

        // this is an embedded wallet account

        // embedded wallet requires an RPC URL to broadcast
        // since 0xkey does not broadcast transactions directly
        if (!rpcUrl) {
          throw new ZeroXKeyError(
            "Missing rpcUrl: embedded wallets require an RPC URL to broadcast transactions.",
            ZeroXKeyErrorCodes.SIGN_AND_SEND_TRANSACTION_ERROR,
          );
        }

        const signTransactionResponse = await this.httpClient.signTransaction(
          {
            signWith: walletAccount.address,
            unsignedTransaction,
            type: transactionType,
            ...(organizationId && { organizationId }),
          },
          stampWith,
        );

        const signedTx =
          transactionType === "TRANSACTION_TYPE_ETHEREUM"
            ? `0x${signTransactionResponse.signedTransaction}`
            : signTransactionResponse.signedTransaction;

        const txHash = await broadcastTransaction({
          signedTransaction: signedTx,
          rpcUrl,
          transactionType,
        });

        return txHash;
      },
      {
        errorMessage: "Failed to sign and send transaction",
        errorCode: ZeroXKeyErrorCodes.SIGN_AND_SEND_TRANSACTION_ERROR,
      },
    );
  };

  /**
   * @beta
   * * **API subject to change**
   *
   * Signs and submits an ERC20 `transfer(address,uint256)` as an Ethereum transaction
   * using a 0xkey-managed (embedded) wallet.
   *
   * This is a convenience wrapper around `ethSendTransaction`:
   * - Encodes ERC20 transfer calldata.
   * - Sends a transaction to the token contract.
   * - Returns a `sendTransactionStatusId` for polling with `pollTransactionStatus`.
   *
   * @param params.organizationId - Organization ID to execute the transaction under.
   *                                Defaults to the active session's organization.
   * @param params.stampWith - Optional stamper to authorize signing (e.g., passkey).
   * @param params.transfer - ERC20 transfer parameters.
   * @returns A promise resolving to the `sendTransactionStatusId`.
   * @throws {ZeroXKeyError} If amount encoding fails or 0xkey rejects the transaction.
   */
  ethSendErc20Transfer = async (
    params: EthSendErc20TransferParams,
  ): Promise<string> => {
    const {
      organizationId,
      stampWith = this.config.defaultStamperType,
      transfer,
    } = params;

    const {
      from,
      to,
      tokenAddress,
      amount,
      caip2,
      nonce,
      gasLimit,
      maxFeePerGas,
      maxPriorityFeePerGas,
      sponsor,
    } = transfer;

    return withZeroXKeyErrorHandling(
      async () => {
        let parsedAmount: bigint;
        try {
          parsedAmount = BigInt(amount);
        } catch {
          throw new ZeroXKeyError(
            "Invalid ERC20 amount. Use a base-unit integer string.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        const data = encodeFunctionData({
          abi: ERC20_TRANSFER_ABI,
          functionName: "transfer",
          args: [to as `0x${string}`, parsedAmount],
        });

        return this.ethSendTransaction({
          ...(organizationId !== undefined ? { organizationId } : {}),
          ...(stampWith !== undefined ? { stampWith } : {}),
          transaction: {
            from,
            to: tokenAddress,
            caip2,
            data,
            ...(sponsor !== undefined ? { sponsor } : {}),
            ...(nonce ? { nonce } : {}),
            ...(gasLimit ? { gasLimit } : {}),
            ...(maxFeePerGas ? { maxFeePerGas } : {}),
            ...(maxPriorityFeePerGas ? { maxPriorityFeePerGas } : {}),
          },
        });
      },
      {
        errorMessage: "Failed to sign and send ERC20 transfer",
        errorCode: ZeroXKeyErrorCodes.ETH_SEND_TRANSACTION_ERROR,
      },
    );
  };

  /**
   * @beta
   * * **API subject to change**
   *
   * Signs and submits an Ethereum transaction using a 0xkey-managed (embedded) wallet.
   *
   * This method performs **authorization and signing**, and submits the transaction
   * to ZeroXKey’s coordinator. It **does not perform any polling** — callers must use
   * `pollTransactionStatus` to obtain the final on-chain result.
   *
   * Behavior:
   *
   * - **Connected wallets**
   *   - Connected wallets are **not supported** by this method.
   *   - They must instead use `signAndSendTransaction`.
   *
   * - **Embedded wallets**
   *   - Constructs the payload for 0xkey's `eth_send_transaction` endpoint.
   *   - Forwards transaction fields directly to 0xkey's coordinator.
   *   - Signs and submits the transaction through 0xkey.
   *   - Returns a `sendTransactionStatusId`, which the caller must pass to
   *     `pollTransactionStatus` to obtain the final result (tx hash + status).
   *
   * @param params.organizationId - Organization ID to execute the transaction under.
   *                                Defaults to the active session's organization.
   *
   * @param params.stampWith - Optional stamper to authorize signing (e.g., passkey).
   *
   * @param params.transaction - The Ethereum transaction details.
   * @returns A promise resolving to the `sendTransactionStatusId`.
   *          This ID must be passed to `pollTransactionStatus`.
   *
   * @throws {ZeroXKeyError} If the transaction is invalid or 0xkey rejects it.
   */
  ethSendTransaction = async (
    params: EthSendTransactionParams,
  ): Promise<string> => {
    const {
      organizationId: organizationIdFromParams,
      stampWith = this.config.defaultStamperType,
      transaction,
    } = params;

    const {
      from,
      to,
      caip2,
      value,
      data,
      nonce,
      gasLimit,
      maxFeePerGas,
      maxPriorityFeePerGas,
      sponsor,
      gasStationNonce,
    } = transaction;

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = organizationIdFromParams || session?.organizationId;
    if (!organizationId) {
      throw new ZeroXKeyError(
        "Organization ID must be provided to send a transaction",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        //
        // Build 0xkey intent
        //
        const intent: TEthSendTransactionBody = {
          from,
          to,
          caip2,
          ...(value ? { value } : {}),
          ...(data ? { data } : {}),
          ...(nonce !== undefined ? { nonce } : {}),
        };

        if (sponsor) {
          intent.sponsor = true;
          if (gasStationNonce !== undefined)
            intent.gasStationNonce = gasStationNonce;
        } else {
          if (gasLimit) intent.gasLimit = gasLimit;
          if (maxFeePerGas) intent.maxFeePerGas = maxFeePerGas;
          if (maxPriorityFeePerGas)
            intent.maxPriorityFeePerGas = maxPriorityFeePerGas;
        }

        //
        // Submit to 0xkey
        //
        const resp = await this.httpClient.ethSendTransaction({
          ...intent,
          organizationId,
        });

        const id = resp.sendTransactionStatusId;
        if (!id) {
          throw new ZeroXKeyError(
            "Missing sendTransactionStatusId",
            ZeroXKeyErrorCodes.ETH_SEND_TRANSACTION_ERROR,
          );
        }

        return id;
      },
      {
        errorMessage: "Failed to sign and send Ethereum transaction",
        errorCode: ZeroXKeyErrorCodes.ETH_SEND_TRANSACTION_ERROR,
      },
    );
  };

  /**
   * @beta
   * * **API subject to change**
   *
   * Signs and submits a Solana transaction using a 0xkey-managed (embedded) wallet.
   *
   * This method performs **authorization and signing**, and submits the transaction
   * to ZeroXKey’s coordinator. It **does not perform any polling** — callers must use
   * `pollTransactionStatus` to obtain the final on-chain result.
   *
   * Behavior:
   *
   * - **Connected wallets**
   *   - Connected wallets are **not supported** by this method.
   *   - They must instead use `signAndSendTransaction`.
   *
   * - **Embedded wallets**
   *   - Constructs the payload for 0xkey's `sol_send_transaction` endpoint.
   *   - Signs and submits the transaction through 0xkey.
   *   - Returns a `sendTransactionStatusId`, which the caller must pass to
   *     `pollTransactionStatus` to obtain the final result (signature + status).
   *
   * @param params.organizationId - Organization ID to execute the transaction under.
   *                                Defaults to the active session's organization.
   * @param params.stampWith - Optional stamper to authorize signing (e.g., passkey).
   * @param params.transaction - The Solana transaction details.
   * @returns A promise resolving to the `sendTransactionStatusId`.
   *          This ID must be passed to `pollTransactionStatus`.
   * @throws {ZeroXKeyError} If the transaction is invalid or 0xkey rejects it.
   */
  solSendTransaction = async (
    params: SolSendTransactionParams,
  ): Promise<string> => {
    const {
      organizationId: organizationIdFromParams,
      stampWith = this.config.defaultStamperType,
      transaction,
    } = params;

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = organizationIdFromParams || session?.organizationId;
    if (!organizationId) {
      throw new ZeroXKeyError(
        "Organization ID must be provided to send a transaction",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const intent: TSolSendTransactionBody = {
          unsignedTransaction: transaction.unsignedTransaction,
          signWith: transaction.signWith,
          caip2: transaction.caip2,
          ...(transaction.sponsor !== undefined
            ? { sponsor: transaction.sponsor }
            : {}),
          ...(transaction.recentBlockhash
            ? { recentBlockhash: transaction.recentBlockhash }
            : {}),
        };

        const resp = await this.httpClient.solSendTransaction(
          {
            ...intent,
            organizationId,
          },
          stampWith,
        );

        const id = resp.sendTransactionStatusId;
        if (!id) {
          throw new ZeroXKeyError(
            "Missing sendTransactionStatusId",
            ZeroXKeyErrorCodes.SOL_SEND_TRANSACTION_ERROR,
          );
        }

        return id;
      },
      {
        errorMessage: "Failed to sign and send Solana transaction",
        errorCode: ZeroXKeyErrorCodes.SOL_SEND_TRANSACTION_ERROR,
      },
    );
  };

  /**
   * Signs and sends a native TRX transfer or TRC-20 token transfer.
   *
   * Tron has no client-buildable nonce/replay-window primitive (unlike
   * Solana's recent blockhash): the Coordinator always builds the unsigned
   * transaction server-side from `transaction`, so there is no
   * `unsignedTransaction` field to provide here.
   *
   * Set `transaction.contractAddress` for a TRC-20 `transfer(address,uint256)`
   * (with the atomic-unit amount in `transaction.tokenAmount`); omit it for a
   * native TRX transfer (amount in sun via `transaction.value`).
   */
  tronSendTransaction = async (
    params: TronSendTransactionParams,
  ): Promise<string> => {
    const {
      organizationId: organizationIdFromParams,
      stampWith = this.config.defaultStamperType,
      transaction,
    } = params;

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = organizationIdFromParams || session?.organizationId;
    if (!organizationId) {
      throw new ZeroXKeyError(
        "Organization ID must be provided to send a transaction",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const intent: TTronSendTransactionBody = {
          from: transaction.from,
          to: transaction.to,
          caip2: transaction.caip2,
          ...(transaction.value ? { value: transaction.value } : {}),
          ...(transaction.contractAddress
            ? { contractAddress: transaction.contractAddress }
            : {}),
          ...(transaction.tokenAmount
            ? { tokenAmount: transaction.tokenAmount }
            : {}),
        };

        const resp = await this.httpClient.tronSendTransaction(
          {
            ...intent,
            organizationId,
          },
          stampWith,
        );

        const id = resp.sendTransactionStatusId;
        if (!id) {
          throw new ZeroXKeyError(
            "Missing sendTransactionStatusId",
            ZeroXKeyErrorCodes.TRON_SEND_TRANSACTION_ERROR,
          );
        }

        return id;
      },
      {
        errorMessage: "Failed to sign and send Tron transaction",
        errorCode: ZeroXKeyErrorCodes.TRON_SEND_TRANSACTION_ERROR,
      },
    );
  };

  /**
   * @beta
   * **API subject to change**
   *
   * Polls 0xkey for the final result of a previously submitted transaction.
   *
   * This function repeatedly calls `getSendTransactionStatus` until the transaction
   * reaches a terminal state.
   *
   * Terminal states:
   * - **COMPLETED** or **INCLUDED** → resolves with chain-specific transaction details
   * - **FAILED** rejects with an error
   *
   * Behavior:
   *
   * - Queries 0xkey every 500ms.
   * - Stops polling automatically when a terminal state is reached.
   * - Returns the full status payload from 0xkey.
   * - When available, Ethereum transaction details are exposed at `resp.eth.txHash`.
   *
   * @param params.organizationId - Organization ID under which the transaction was submitted.
   * @param params.sendTransactionStatusId - Status ID returned by `ethSendTransaction` or `solSendTransaction`.
   * @param params.pollingIntervalMs - Optional polling interval in milliseconds (default: 500ms).
   * @param params.stampWith - Optional stamper to use for polling.
   *
   * @returns A promise resolving to the transaction status payload if successful.
   * @throws {ZeroXKeyError} If the transaction fails, is cancelled, or times out.
   */

  async pollTransactionStatus(
    params: PollTransactionStatusParams,
  ): Promise<TGetSendTransactionStatusResponse> {
    const {
      organizationId: organizationIdFromParams,
      stampWith = this.config.defaultStamperType,
      sendTransactionStatusId,
      pollingIntervalMs,
    } = params;

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = organizationIdFromParams || session?.organizationId;
    if (!organizationId) {
      throw new ZeroXKeyError(
        "Organization ID must be provided to fetch user",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }
    return withZeroXKeyErrorHandling(
      async () => {
        return new Promise((resolve, reject) => {
          const interval = pollingIntervalMs ?? 500;
          const timeoutMs = 60_000; // 1 minute

          const ref = setInterval(async () => {
            const resp = await this.httpClient.getSendTransactionStatus({
              organizationId,
              sendTransactionStatusId,
            });

            const txStatus = resp?.txStatus;

            if (!txStatus) return;

            if (txStatus === "FAILED" || txStatus === "CANCELLED") {
              // TODO: use API enum in the future
              clearInterval(ref);
              clearTimeout(timeoutRef);
              reject(
                new ZeroXKeyError(
                  resp.error?.message || `Transaction ${resp.txStatus}`,
                  ZeroXKeyErrorCodes.POLL_TRANSACTION_STATUS_ERROR,
                  resp,
                ),
              );
              return;
            }

            if (txStatus === "COMPLETED" || txStatus === "INCLUDED") {
              // TODO: use API enum in the future
              clearInterval(ref);
              clearTimeout(timeoutRef);
              resolve(resp);
            }
          }, interval);

          const timeoutRef = setTimeout(() => {
            clearInterval(ref);
            reject(new Error("Polling timed out after 1 minute"));
          }, timeoutMs);
        });
      },
      {
        errorMessage: "Failed to poll transaction status",
        errorCode: ZeroXKeyErrorCodes.POLL_TRANSACTION_STATUS_ERROR,
      },
    );
  }

  /**
   * Fetches the user details for the current session or a specified user.
   *
   * - Retrieves user details from the 0xkey API using the provided userId and organizationId, or defaults to those from the active session.
   * - If no userId is provided, the userId from the current session is used.
   * - If no organizationId is provided, the organizationId from the current session is used.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * - Ensures that an active session exists before making the request.
   *
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @param params.userId - user ID to fetch specific user details (defaults to the current session's userId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to a `v1User` object containing the user details.
   * @throws {ZeroXKeyError} If there is no active session, if there is no userId, or if there is an error fetching user details.
   */
  fetchUser = async (params?: FetchUserParams): Promise<v1User> => {
    const {
      organizationId: organizationIdFromParams,
      userId: userIdFromParams,
      stampWith = this.config.defaultStamperType,
    } = params || {};
    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const userId = userIdFromParams || session?.userId;
    if (!userId) {
      throw new ZeroXKeyError(
        "User ID must be provided to fetch user",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    const organizationId = organizationIdFromParams || session?.organizationId;
    if (!organizationId) {
      throw new ZeroXKeyError(
        "Organization ID must be provided to fetch user",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const userResponse = await this.httpClient.getUser(
          { organizationId, userId },
          stampWith,
        );

        if (!userResponse || !userResponse.user) {
          throw new ZeroXKeyError(
            "No user found in the response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }

        return userResponse.user;
      },
      {
        errorMessage: "Failed to fetch user",
        errorCode: ZeroXKeyErrorCodes.FETCH_USER_ERROR,
      },
    );
  };

  /**
   * Fetches an existing user by P-256 API key public key, or creates a new one if none exists.
   *
   * - This function is idempotent: multiple calls with the same `publicKey` will always return the same user.
   * - Attempts to find a user whose API keys include the given P-256 public key.
   * - If a matching user is found, it is returned as-is.
   * - If no matching user is found, a new user is created with the given public key as a P-256 API key.
   *
   * @param params.publicKey - the P-256 public key to use for lookup and creation.
   * @param params.createParams.userName - optional username to assign if creating a new user (defaults to `"Public Key User"`).
   * @param params.createParams.apiKeyName - optional API key name to assign if creating a new API key (defaults to `public-key-user-${publicKey}`).
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to the existing or newly created {@link v1User}.
   * @throws {ZeroXKeyError} If there is no active session, if the input is invalid, if user retrieval fails, or if user creation fails.
   */
  fetchOrCreateP256ApiKeyUser = async (
    params: FetchOrCreateP256ApiKeyUserParams,
  ): Promise<v1User> => {
    const {
      publicKey,
      createParams,
      stampWith = this.config.defaultStamperType,
      organizationId: organizationIdFromParams,
    } = params;

    return withZeroXKeyErrorHandling(
      async () => {
        const session = await getActiveSessionOrThrowIfRequired(
          stampWith,
          this.storageManager.getActiveSession,
        );

        const organizationId =
          organizationIdFromParams || session?.organizationId;
        if (!organizationId) {
          throw new ZeroXKeyError(
            "Organization ID is required to fetch or create P-256 API key user.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        // we validate their input
        if (!publicKey?.trim()) {
          throw new ZeroXKeyError(
            "'publicKey' is required and cannot be empty.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        const usersResponse = await this.httpClient.getUsers(
          {
            organizationId,
          },
          stampWith,
        );
        if (!usersResponse || !usersResponse.users) {
          throw new ZeroXKeyError(
            "No users found in the response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }

        const userWithPublicKey = usersResponse.users.find((user) =>
          user.apiKeys.some(
            (apiKey) =>
              apiKey.credential.publicKey === publicKey &&
              apiKey.credential.type === "CREDENTIAL_TYPE_API_KEY_P256",
          ),
        );

        // the user already exists, so we return it
        if (userWithPublicKey) {
          return userWithPublicKey;
        }

        // at this point we know the user doesn't exist, so we create it
        const userName = createParams?.userName?.trim() || "Public Key User";
        const apiKeyName =
          createParams?.apiKeyName?.trim() || `public-key-user-${publicKey}`;

        const createUserResp = await this.httpClient.createUsers(
          {
            organizationId,
            users: [
              {
                userName: userName,
                userTags: [],
                apiKeys: [
                  {
                    apiKeyName: apiKeyName,
                    curveType: "API_KEY_CURVE_P256",
                    publicKey,
                  },
                ],
                authenticators: [],
                oauthProviders: [],
              },
            ],
          },
          stampWith,
        );

        if (
          !createUserResp?.userIds ||
          createUserResp.userIds.length === 0 ||
          !createUserResp.userIds[0]
        ) {
          throw new ZeroXKeyError(
            "Failed to create P-256 API key user",
            ZeroXKeyErrorCodes.CREATE_USERS_ERROR,
          );
        }

        const newUserId = createUserResp.userIds[0];

        return await this.fetchUser({
          organizationId,
          userId: newUserId,
          stampWith,
        });
      },
      {
        errorMessage: "Failed to get or create P-256 API key user",
        errorCode: ZeroXKeyErrorCodes.CREATE_USERS_ERROR,
      },
    );
  };

  /**
   * Fetches each requested policy if it exists, or creates it if it does not.
   *
   * - This function is idempotent: multiple calls with the same policies will not create duplicates.
   * - For every policy in the request:
   *   - If it already exists, it is returned with its `policyId`.
   *   - If it does not exist, it is created and returned with its new `policyId`.
   *
   * @param params.policies - the list of policies to fetch or create.
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @returns A promise that resolves to an array of objects, each containing:
   *          - `policyId`: the unique identifier of the policy.
   *          - `policyName`: human-readable name of the policy.
   *          - `effect`: the instruction to DENY or ALLOW an activity.
   *          - `condition`: (optional) the condition expression that triggers the effect.
   *          - `consensus`: (optional) the consensus expression that triggers the effect.
   *          - `notes`: (optional) developer notes or description for the policy.
   * @throws {ZeroXKeyError} If there is no active session, if the input is invalid,
   *                        if fetching policies fails, or if creating policies fails.
   */
  fetchOrCreatePolicies = async (
    params: FetchOrCreatePoliciesParams,
  ): Promise<FetchOrCreatePoliciesResult> => {
    const { policies, stampWith = this.config.defaultStamperType } = params;

    return await withZeroXKeyErrorHandling(
      async () => {
        const session = await getActiveSessionOrThrowIfRequired(
          stampWith,
          this.storageManager.getActiveSession,
        );

        if (!Array.isArray(policies) || policies.length === 0) {
          throw new ZeroXKeyError(
            "'policies' must be a non-empty array of policy definitions.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        const organizationId =
          params?.organizationId ?? session?.organizationId;
        if (!organizationId) {
          throw new ZeroXKeyError(
            "Organization ID is required to fetch or create policies.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        // we first fetch existing policies
        const existingPoliciesResponse = await this.httpClient.getPolicies(
          {
            organizationId,
          },
          stampWith,
        );
        const existingPolicies = existingPoliciesResponse.policies || [];

        // we create a map of existing policies by their signature
        // where the policySignature maps to its policyId
        const existingPoliciesSignatureMap: Record<string, string> = {};
        for (const existingPolicy of existingPolicies) {
          const signature = getPolicySignature(existingPolicy);
          existingPoliciesSignatureMap[signature] = existingPolicy.policyId;
        }

        // we go through each requested policy and check if it already exists
        // if it exists, we add it to the alreadyExistingPolicies list
        // if it doesn't exist, we add it to the missingPolicies list
        const alreadyExistingPolicies: (v1CreatePolicyIntentV3 & {
          policyId: string;
        })[] = [];
        const missingPolicies: v1CreatePolicyIntentV3[] = [];

        for (const policy of policies) {
          const existingId =
            existingPoliciesSignatureMap[getPolicySignature(policy)];
          if (existingId) {
            alreadyExistingPolicies.push({ ...policy, policyId: existingId });
          } else {
            missingPolicies.push(policy);
          }
        }

        // if there are no missing policies, that means we're done
        // so we return them with their respective IDs
        if (missingPolicies.length === 0) {
          return alreadyExistingPolicies;
        }

        // at this point we know there is at least one missing policy.
        // so we create the missing policies and then return the full list

        const createPoliciesResponse = await this.httpClient.createPolicies(
          {
            organizationId,
            policies: missingPolicies,
          },
          stampWith,
        );

        // assign returned IDs back to the missing ones in order
        if (!createPoliciesResponse || !createPoliciesResponse.policyIds) {
          throw new ZeroXKeyError(
            "Failed to create missing policies",
            ZeroXKeyErrorCodes.CREATE_POLICY_ERROR,
          );
        }

        const newlyCreatedPolicies = missingPolicies.map((p, idx) => ({
          ...p,

          // we can safely assert the ID exists because we know 0xkey's api
          // will return one ID for each created policy or throw an error
          policyId: createPoliciesResponse.policyIds[idx]!,
        }));

        // we return the full list of policies, both existing and the newly created
        // which includes each of their respective IDs
        return [...alreadyExistingPolicies, ...newlyCreatedPolicies];
      },
      {
        errorMessage: "Failed to get or create policies",
        errorCode: ZeroXKeyErrorCodes.CREATE_USERS_ERROR,
      },
    );
  };

  /**
   * Updates the user's email address.
   *
   * - This function updates the user's email address and, if provided, verifies it using a verification token (typically from an OTP flow).
   * - If a userId is provided, it updates the email for that specific user; otherwise, it uses the current session's userId.
   * - If a verificationToken is not provided, the email will be updated but will not be marked as verified.
   * - Automatically ensures an active session exists before making the request.
   * - Handles session management and error reporting for both update and verification flows.
   *
   * @param params.email - new email address to set for the user.
   * @param params.verificationToken - verification token from OTP email verification (required if verifying the email).
   * @param params.userId - user ID to update a specific user's email (defaults to the current session's userId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @returns A promise that resolves to the userId of the updated user.
   * @throws {ZeroXKeyError} If there is no active session, if the userId is missing, or if there is an error updating or verifying the user email.
   */
  updateUserEmail = async (params: UpdateUserEmailParams): Promise<string> => {
    const {
      verificationToken,
      email,
      stampWith = this.config.defaultStamperType,
      organizationId,
    } = params;
    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const userId = params?.userId || session?.userId;
    if (!userId) {
      throw new ZeroXKeyError(
        "User ID must be provided to update user email",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        if (verificationToken) {
          const existingUser = await this.httpClient.proxyGetAccount({
            filterType: FilterType.Email,
            filterValue: email,
            verificationToken,
          });

          if (existingUser.organizationId) {
            throw new ZeroXKeyError(
              `Email ${email} is already associated with another user.`,
              ZeroXKeyErrorCodes.ACCOUNT_ALREADY_EXISTS,
            );
          }
        }

        const res = await this.httpClient.updateUserEmail(
          {
            userId: userId,
            userEmail: email,
            ...(verificationToken && { verificationToken }),
            ...(organizationId && { organizationId }),
          },
          stampWith,
        );

        if (!res || !res.userId) {
          throw new ZeroXKeyError(
            "No user ID found in the update user email response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }

        return res.userId;
      },
      {
        errorMessage: "Failed to update user email",
        errorCode: ZeroXKeyErrorCodes.UPDATE_USER_EMAIL_ERROR,
      },
    );
  };

  /**
   * Removes the user's email address.
   *
   * - This function removes the user's email address by setting it to an empty string.
   * - If a userId is provided, it removes the email for that specific user; otherwise, it uses the current session's userId.
   * - Automatically ensures an active session exists before making the request.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.userId - user ID to remove a specific user's email address (defaults to the current session's userId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @returns A promise that resolves to the userId of the user whose email was removed.
   * @throws {ZeroXKeyError} If there is no active session, if the userId is missing, or if there is an error removing the user email.
   */
  removeUserEmail = async (params?: RemoveUserEmailParams): Promise<string> => {
    const { stampWith = this.config.defaultStamperType, organizationId } =
      params || {};
    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    return withZeroXKeyErrorHandling(
      async () => {
        const userId = params?.userId || session?.userId;
        if (!userId) {
          throw new ZeroXKeyError(
            "User ID must be provided to remove user email",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        const res = await this.httpClient.updateUserEmail(
          {
            userId: userId,
            userEmail: "",
            ...(organizationId && { organizationId }),
          },
          stampWith,
        );
        if (!res || !res.userId) {
          throw new ZeroXKeyError(
            "No user ID found in the remove user email response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }
        return res.userId;
      },
      {
        errorMessage: "Failed to remove user email",
        errorCode: ZeroXKeyErrorCodes.UPDATE_USER_EMAIL_ERROR,
      },
    );
  };

  /**
   * Updates the user's phone number.
   *
   * - This function updates the user's phone number and, if provided, verifies it using a verification token (from an OTP flow).
   * - If a userId is provided, it updates the phone number for that specific user; otherwise, it uses the current session's userId.
   * - If a verificationToken is not provided, the phone number will be updated but will not be marked as verified.
   * - Automatically ensures an active session exists before making the request.
   * - Handles session management and error reporting for both update and verification flows.
   *
   * @param params.phoneNumber - new phone number to set for the user.
   * @param params.verificationToken - verification token from OTP phone verification (required if verifying the phone number).
   * @param params.userId - user ID to update a specific user's phone number (defaults to the current session's userId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @returns A promise that resolves to the userId of the updated user.
   * @throws {ZeroXKeyError} If there is no active session, if the userId is missing, or if there is an error updating or verifying the user phone number.
   */
  updateUserPhoneNumber = async (
    params: UpdateUserPhoneNumberParams,
  ): Promise<string> => {
    const {
      verificationToken,
      phoneNumber,
      stampWith = this.config.defaultStamperType,
      organizationId,
    } = params;
    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const userId = params?.userId || session?.userId;
    if (!userId) {
      throw new ZeroXKeyError(
        "User ID must be provided to update user phone number",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        if (verificationToken) {
          const existingUser = await this.httpClient.proxyGetAccount({
            filterType: FilterType.Sms,
            filterValue: phoneNumber,
            verificationToken,
          });

          if (existingUser.organizationId) {
            throw new ZeroXKeyError(
              `Phone number ${phoneNumber} is already associated with another user.`,
              ZeroXKeyErrorCodes.ACCOUNT_ALREADY_EXISTS,
            );
          }
        }

        const res = await this.httpClient.updateUserPhoneNumber(
          {
            userId,
            userPhoneNumber: phoneNumber,
            ...(verificationToken && { verificationToken }),
            ...(organizationId && { organizationId }),
          },
          stampWith,
        );

        if (!res || !res.userId) {
          throw new ZeroXKeyError(
            "Failed to update user phone number",
            ZeroXKeyErrorCodes.UPDATE_USER_PHONE_NUMBER_ERROR,
          );
        }

        return res.userId;
      },
      {
        errorMessage: "Failed to update user phone number",
        errorCode: ZeroXKeyErrorCodes.UPDATE_USER_PHONE_NUMBER_ERROR,
      },
    );
  };

  /**
   * Removes the user's phone number.
   *
   * - This function removes the user's phone number by setting it to an empty string.
   * - If a userId is provided, it removes the phone number for that specific user; otherwise, it uses the current session's userId.
   * - Automatically ensures an active session exists before making the request.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.userId - user ID to remove a specific user's phone number (defaults to the current session's userId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @returns A promise that resolves to the userId of the user whose phone number was removed.
   * @throws {ZeroXKeyError} If there is no active session, if the userId is missing, or if there is an error removing the user phone number.
   */
  removeUserPhoneNumber = async (
    params?: RemoveUserPhoneNumberParams,
  ): Promise<string> => {
    const { stampWith = this.config.defaultStamperType, organizationId } =
      params || {};
    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const userId = params?.userId || session?.userId;
    if (!userId) {
      throw new ZeroXKeyError(
        "User ID must be provided to remove user phone number",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const res = await this.httpClient.updateUserPhoneNumber(
          {
            userId,
            userPhoneNumber: "",
            ...(organizationId && { organizationId }),
          },
          stampWith,
        );
        if (!res || !res.userId) {
          throw new ZeroXKeyError(
            "Failed to remove user phone number",
            ZeroXKeyErrorCodes.UPDATE_USER_PHONE_NUMBER_ERROR,
          );
        }
        return res.userId;
      },
      {
        errorMessage: "Failed to remove user phone number",
        errorCode: ZeroXKeyErrorCodes.UPDATE_USER_PHONE_NUMBER_ERROR,
      },
    );
  };

  /**
   * Updates the user's name.
   *
   * - This function updates the user's display name.
   * - If a userId is provided, it updates the name for that specific user; otherwise, it uses the current session's userId.
   * - Automatically ensures an active session exists before making the request.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * - Handles session management and error reporting for the update flow.
   *
   * @param params.userName - new name to set for the user.
   * @param params.userId - user ID to update a specific user's name (defaults to the current session's userId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @returns A promise that resolves to the userId of the updated user.
   * @throws {ZeroXKeyError} If there is no active session, if the userId is missing, or if there is an error updating the user name.
   */
  updateUserName = async (params: UpdateUserNameParams): Promise<string> => {
    const {
      userName,
      stampWith = this.config.defaultStamperType,
      organizationId,
    } = params;
    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const userId = params?.userId || session?.userId;
    if (!userId) {
      throw new ZeroXKeyError(
        "User ID must be provided to update user name",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const res = await this.httpClient.updateUserName(
          {
            userId,
            userName,
            ...(organizationId && { organizationId }),
          },
          stampWith,
        );

        if (!res || !res.userId) {
          throw new ZeroXKeyError(
            "No user ID found in the update user name response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }

        return res.userId;
      },
      {
        errorMessage: "Failed to update user name",
        errorCode: ZeroXKeyErrorCodes.UPDATE_USER_NAME_ERROR,
      },
    );
  };

  /**
   * Adds an OAuth provider to the user.
   *
   * - This function adds an OAuth provider (e.g., Google, Apple) to the user account.
   * - If a userId is provided, it adds the provider for that specific user; otherwise, it uses the current session's userId.
   * - Automatically checks if an account already exists for the provided OIDC token and prevents duplicate associations.
   * - If the user's email is not set or not verified, attempts to update and verify the email using the email from the OIDC token.
   * - Handles session management and error reporting for the add provider flow.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.providerName - name of the OAuth provider to add (e.g., "Google", "Apple").
   * @param params.oidcToken - OIDC token for the OAuth provider.
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @param params.userId - user ID to add the provider for a specific user (defaults to current session's userId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to an array of provider IDs associated with the user.
   * @throws {ZeroXKeyError} If there is no active session, if the account already exists, or if there is an error adding the OAuth provider.
   */
  addOauthProvider = async (
    params: AddOauthProviderParams,
  ): Promise<string[]> => {
    const {
      providerName,
      oidcToken,
      stampWith = this.config.defaultStamperType,
    } = params;
    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    return withZeroXKeyErrorHandling(
      async () => {
        const accountRes = await this.httpClient.proxyGetAccount({
          filterType: "OIDC_TOKEN",
          filterValue: oidcToken,
        });

        if (!accountRes) {
          throw new ZeroXKeyError(
            `Account fetch failed`,
            ZeroXKeyErrorCodes.ACCOUNT_FETCH_ERROR,
          );
        }

        if (
          accountRes.organizationId &&
          accountRes.organizationId !== session?.organizationId
        ) {
          throw new ZeroXKeyError(
            "Account already exists with this OIDC token",
            ZeroXKeyErrorCodes.ACCOUNT_ALREADY_EXISTS,
          );
        }

        const userId = params?.userId || session?.userId;
        if (!userId) {
          throw new ZeroXKeyError(
            "User ID must be provided to add OAuth provider",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        const organizationId =
          params?.organizationId ?? session?.organizationId;
        if (!organizationId) {
          throw new ZeroXKeyError(
            "Organization ID is required to add OAuth provider",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        // parse the oidc token so we can get the email. Pass it in to updateUser then call createOauthProviders. This will be verified by 0xkey.
        const { email: oidcEmail, iss } = jwtDecode<any>(oidcToken) || {};

        if (iss === googleISS) {
          const verifiedSuborg = await this.httpClient.proxyGetAccount({
            filterType: "EMAIL",
            filterValue: oidcEmail,
            oidcToken: oidcToken,
          });

          const isVerified = verifiedSuborg.organizationId === organizationId;

          const user = await this.fetchUser({
            userId,
            stampWith,
          });

          // this block's pupose is for social linking, it's important that we update the email BEFORE we call createOauthProviders
          // since for social linking createOauthProviders will mark the email as verified as long as it's the same one that lives in the
          // OIDC token.
          if (!user?.userEmail && !isVerified) {
            // we cannot use our sugared updateUserEmail here since we need to pass in the oidcToken in case Require Verification Token On Account Lookup is enabled
            // in the dashboard
            const existingUser = await this.httpClient.proxyGetAccount({
              filterType: FilterType.Email,
              filterValue: oidcEmail,
              oidcToken: oidcToken,
            });

            if (existingUser.organizationId) {
              throw new ZeroXKeyError(
                `Email ${oidcEmail} is already associated with another user.`,
                ZeroXKeyErrorCodes.ACCOUNT_ALREADY_EXISTS,
              );
            }

            // update and verify their email since we got it from a verified OIDC token
            await this.httpClient.updateUserEmail(
              {
                userId,
                userEmail: oidcEmail,
                organizationId,
              },
              stampWith,
            );
          }
        }

        const createProviderRes = await this.httpClient.createOauthProviders(
          {
            userId,
            oauthProviders: [
              {
                providerName,
                oidcToken,
              },
            ],
          },
          stampWith,
        );

        if (!createProviderRes) {
          throw new ZeroXKeyError(
            "Failed to create OAuth provider",
            ZeroXKeyErrorCodes.ADD_OAUTH_PROVIDER_ERROR,
          );
        }

        return createProviderRes?.providerIds || [];
      },
      {
        errorMessage: "Failed to add OAuth provider",
        errorCode: ZeroXKeyErrorCodes.ADD_OAUTH_PROVIDER_ERROR,
      },
    );
  };

  /**
   * Removes a list of OAuth providers from the user.
   *
   * - This function removes OAuth providers (e.g., Google, Apple) from the user's account.
   * - If a userId is provided, it removes the providers for that specific user; otherwise, it uses the current session's userId.
   * - Automatically ensures an active session exists before making the request.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * - Returns an array of remaining provider IDs associated with the user after removal.
   *
   * @param params.providerIds - IDs of the OAuth providers to remove.
   * @param params.userId - user ID to remove the provider for a specific user (defaults to the current session's userId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @returns A promise that resolves to an array of provider IDs that were removed.
   * @throws {ZeroXKeyError} If there is no active session, if the userId is missing, or if there is an error removing the OAuth provider.
   */
  removeOauthProviders = async (
    params: RemoveOauthProvidersParams,
  ): Promise<string[]> => {
    const {
      providerIds,
      stampWith = this.config.defaultStamperType,
      organizationId,
    } = params;
    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const userId = params?.userId || session?.userId;
    if (!userId) {
      throw new ZeroXKeyError(
        "User ID must be provided to remove OAuth provider",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const res = await this.httpClient.deleteOauthProviders(
          {
            userId,
            providerIds,
            ...(organizationId && { organizationId }),
          },
          stampWith,
        );
        if (!res) {
          throw new ZeroXKeyError(
            "Failed to remove OAuth provider",
            ZeroXKeyErrorCodes.REMOVE_OAUTH_PROVIDER_ERROR,
          );
        }
        return res.providerIds;
      },
      {
        errorMessage: "Failed to remove OAuth provider",
        errorCode: ZeroXKeyErrorCodes.REMOVE_OAUTH_PROVIDER_ERROR,
      },
    );
  };

  /**
   * Adds a new passkey authenticator for the user.
   *
   * - This function prompts the user to create a new passkey (WebAuthn/FIDO2) and adds it as an authenticator for the user.
   * - Handles both web and React Native environments, automatically selecting the appropriate passkey creation flow.
   * - If a userId is provided, the passkey is added for that specific user; otherwise, it uses the current session's userId.
   * - The passkey's name and display name can be customized; if not provided, defaults are generated.
   * - The resulting passkey attestation and challenge are registered with ZeroXKey as a new authenticator.
   *
   * @param params.name - name of the passkey (defaults to "0xkey Passkey-`timestamp`").
   * @param params.displayName - display name of the passkey (defaults to the value of `name`).
   * @param params.userId - user ID to add the passkey for a specific user (defaults to the current session's userId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @returns A promise that resolves to an array of authenticator IDs for the newly added passkey(s).
   * @throws {ZeroXKeyError} If there is no active session, if passkey creation fails, or if there is an error adding the passkey.
   */
  addPasskey = async (params?: AddPasskeyParams): Promise<string[]> => {
    const { stampWith = this.config.defaultStamperType, organizationId } =
      params || {};
    const name = params?.name || `0xkey Passkey-${Date.now()}`;

    return withZeroXKeyErrorHandling(
      async () => {
        const session = await getActiveSessionOrThrowIfRequired(
          stampWith,
          this.storageManager.getActiveSession,
        );

        const userId = params?.userId || session?.userId;
        if (!userId) {
          throw new ZeroXKeyError(
            "User ID must be provided to add passkey",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        const { encodedChallenge, attestation } = await this.createPasskey({
          name,
        });

        if (!attestation || !encodedChallenge) {
          throw new ZeroXKeyError(
            "Failed to create passkey challenge and attestation",
            ZeroXKeyErrorCodes.CREATE_PASSKEY_ERROR,
          );
        }

        const res = await this.httpClient.createAuthenticators(
          {
            userId,
            authenticators: [
              {
                authenticatorName: name,
                challenge: encodedChallenge,
                attestation,
              },
            ],
            ...(organizationId && { organizationId }),
          },
          stampWith,
        );

        return res?.authenticatorIds || [];
      },
      {
        errorMessage: "Failed to add passkey",
        errorCode: ZeroXKeyErrorCodes.ADD_PASSKEY_ERROR,
      },
    );
  };

  /**
   * Removes passkeys (authenticator) from the user.
   *
   * - This function removes passkeys (WebAuthn/FIDO2 authenticators) from the user's account.
   * - If a userId is provided, it removes the passkeys for that specific user; otherwise, it uses the current session's userId.
   * - Automatically ensures an active session exists before making the request.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * - Returns an array of remaining authenticator IDs for the user after removal.
   *
   * @param params.authenticatorIds - IDs of the authenticators (passkeys) to remove.
   * @param params.userId - user ID to remove the passkeys for a specific user (defaults to the current session's userId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @returns A promise that resolves to an array of authenticator IDs that were removed.
   * @throws {ZeroXKeyError} If there is no active session, if the userId is missing, or if there is an error removing the passkeys.
   */
  removePasskeys = async (params: RemovePasskeyParams): Promise<string[]> => {
    const {
      authenticatorIds,
      stampWith = this.config.defaultStamperType,
      organizationId,
    } = params;

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const userId = params?.userId || session?.userId;
    if (!userId) {
      throw new ZeroXKeyError(
        "User ID must be provided to remove passkey",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const res = await this.httpClient.deleteAuthenticators(
          {
            userId,
            authenticatorIds,
            ...(organizationId && { organizationId }),
          },
          stampWith,
        );
        if (!res) {
          throw new ZeroXKeyError(
            "No response found in the remove passkey response",
            ZeroXKeyErrorCodes.REMOVE_PASSKEY_ERROR,
          );
        }
        return res.authenticatorIds;
      },
      {
        errorMessage: "Failed to remove passkey",
        errorCode: ZeroXKeyErrorCodes.REMOVE_PASSKEY_ERROR,
      },
    );
  };

  /**
   * Creates a new wallet for sub-organization.
   *
   * - This function creates a new wallet for the current sub-organization.
   * - If an organizationId is provided, the wallet will be created under that specific sub-organization; otherwise, it uses the current session's organizationId.
   * - If a list of address formats is provided, accounts will be created in the wallet based on those formats (starting from path index 0).
   * - If a list of account parameters is provided, those accounts will be created in the wallet.
   * - If no accounts or address formats are provided, default Ethereum and Solana accounts will be created.
   * - Optionally allows specifying the mnemonic length for the wallet seed phrase (defaults to 12).
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.walletName - name of the wallet to create.
   * @param params.accounts - array of account parameters or address formats to create in the wallet.
   * @param params.organizationId - organization ID to create the wallet under a specific sub-organization (defaults to the current session's organizationId).
   * @param params.mnemonicLength - mnemonic length for the wallet seed phrase (defaults to 12).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to the ID of the newly created wallet.
   * @throws {ZeroXKeyError} If there is no active session or if there is an error creating the wallet.
   */
  createWallet = async (params: CreateWalletParams): Promise<string> => {
    const {
      walletName,
      accounts,
      organizationId: organizationIdFromParams,
      mnemonicLength,
      stampWith = this.config.defaultStamperType,
    } = params;

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = organizationIdFromParams || session?.organizationId;
    if (!organizationId) {
      throw new ZeroXKeyError(
        "Organization ID must be provided to create wallet",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    let walletAccounts: v1WalletAccountParams[] = [];
    if (accounts && !isWalletAccountArray(accounts)) {
      walletAccounts = generateWalletAccountsFromAddressFormat({
        addresses: accounts,
      });
    } else {
      walletAccounts = (accounts as v1WalletAccountParams[]) || [
        ...DEFAULT_ETHEREUM_ACCOUNTS,
        ...DEFAULT_SOLANA_ACCOUNTS,
      ];
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const res = await this.httpClient.createWallet(
          {
            organizationId: organizationId,
            walletName,
            accounts: walletAccounts,
            mnemonicLength: mnemonicLength || 12,
          },
          stampWith,
        );
        if (!res || !res.walletId) {
          throw new ZeroXKeyError(
            "No wallet found in the create wallet response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }
        return res.walletId;
      },
      {
        errorMessage: "Failed to create wallet",
        errorCode: ZeroXKeyErrorCodes.CREATE_WALLET_ERROR,
      },
    );
  };

  /**
   * Creates new accounts in the specified wallet.
   *
   * - This function creates new wallet accounts based on the provided account parameters or address formats.
   * - If a walletId is provided, it creates the accounts in that specific wallet; otherwise, it uses the current session's wallet.
   * - If a list of address formats is provided, it will create accounts in the wallet based on those formats, automatically determining the next available path indexes to avoid duplicates with existing accounts.
   * - If account parameters are provided, they are used directly for account creation.
   * - Automatically queries existing wallet accounts to prevent duplicate account creation for the same address format and path.
   * - Supports stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.accounts - An array of account parameters or address formats to create in the wallet.
   * @param params.walletId - ID of the wallet to create accounts in.
   * @param params.organizationId - organization ID to create the accounts under a specific organization (walletId must be associated with the sub-organization).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to an array of addresses for the newly created accounts.
   * @throws {ZeroXKeyError} If there is no active session, if the wallet does not exist, or if there is an error creating the wallet accounts.
   */
  createWalletAccounts = async (
    params: CreateWalletAccountsParams,
  ): Promise<string[]> => {
    const {
      accounts,
      walletId,
      organizationId: organizationIdFromParams,
      stampWith = this.config.defaultStamperType,
    } = params;

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = organizationIdFromParams || session?.organizationId;
    if (!organizationId) {
      throw new ZeroXKeyError(
        "Organization ID must be provided to create wallet accounts",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        let walletAccounts: v1WalletAccountParams[] = [];
        if (accounts && !isWalletAccountArray(accounts)) {
          // Query existing wallet accounts to avoid duplicates
          const existingWalletAccounts =
            await this.httpClient.getWalletAccounts(
              {
                walletId,
                organizationId: organizationId,
                paginationOptions: { limit: "100" },
              },
              stampWith,
            );
          walletAccounts = generateWalletAccountsFromAddressFormat({
            addresses: accounts,
            existingWalletAccounts: existingWalletAccounts.accounts || [],
          });
        } else {
          walletAccounts = accounts;
        }

        const res = await this.httpClient.createWalletAccounts(
          {
            organizationId: organizationId,
            walletId,
            accounts: walletAccounts,
          },
          stampWith,
        );

        if (!res || !res.addresses) {
          throw new ZeroXKeyError(
            "No account found in the create wallet account response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }
        return res.addresses;
      },
      {
        errorMessage: "Failed to create wallet account",
        errorCode: ZeroXKeyErrorCodes.CREATE_WALLET_ACCOUNT_ERROR,
      },
    );
  };

  /**
   * Exports a wallet as an encrypted bundle.
   *
   * - This function exports the specified wallet and its accounts as an encrypted bundle, suitable for backup or transfer.
   * - The exported bundle contains the wallet's seed phrase, encrypted to the provided target public key.
   * - If a targetPublicKey is provided, the bundle will be encrypted to that public key; otherwise, an error will be thrown.
   * - If an organizationId is provided, the wallet will be exported under that sub-organization; otherwise, the current session's organizationId is used.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * - The exported bundle can later be imported using the `importWallet` method.
   *
   * @param params.walletId - ID of the wallet to export.
   * @param params.targetPublicKey - public key to encrypt the bundle to (required).
   * @param params.organizationId - organization ID to export the wallet under a specific sub-organization (walletId must be associated with the sub-organization).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to an `ExportBundle` object containing the encrypted wallet seed phrase and metadata.
   * @throws {ZeroXKeyError} If there is no active session, if the targetPublicKey is missing, or if there is an error exporting the wallet.
   */
  exportWallet = async (params: ExportWalletParams): Promise<ExportBundle> => {
    const {
      walletId,
      targetPublicKey,
      stampWith = this.config.defaultStamperType,
      organizationId: organizationIdFromParams,
    } = params;

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = organizationIdFromParams || session?.organizationId;
    if (!organizationId) {
      throw new ZeroXKeyError(
        "Organization ID must be provided to export wallet",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const res = await this.httpClient.exportWallet(
          {
            walletId,
            targetPublicKey,
            organizationId: organizationId,
          },
          stampWith,
        );

        if (!res.exportBundle) {
          throw new ZeroXKeyError(
            "No export bundle found in the response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }
        return res.exportBundle as ExportBundle;
      },
      {
        errorMessage: "Failed to export wallet",
        errorCode: ZeroXKeyErrorCodes.EXPORT_WALLET_ERROR,
      },
    );
  };

  /**
   * Exports a private key as an encrypted bundle.
   *
   * - This function exports the specified private key as an encrypted bundle, suitable for backup or transfer.
   * - The exported bundle contains the private key's key material, encrypted to the provided target public key.
   * - If a targetPublicKey is provided, the bundle will be encrypted to that public key; otherwise, an error will be thrown.
   * - If an organizationId is provided, the private key will be exported under that sub-organization; otherwise, the current session's organizationId is used.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.privateKeyId - ID of the private key to export.
   * @param params.targetPublicKey - public key to encrypt the bundle to (required).
   * @param params.organizationId - organization ID to export the private key under a specific sub
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to an `ExportBundle` object containing the encrypted private key and metadata.
   * @throws {ZeroXKeyError} If there is no active session, if the targetPublicKey is missing, or if there is an error exporting the private key.
   */
  exportPrivateKey = async (
    params: ExportPrivateKeyParams,
  ): Promise<ExportBundle> => {
    const {
      privateKeyId,
      targetPublicKey,
      stampWith = this.config.defaultStamperType,
      organizationId: organizationIdFromParams,
    } = params;

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = organizationIdFromParams || session?.organizationId;
    if (!organizationId) {
      throw new ZeroXKeyError(
        "Organization ID must be provided to export private key",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const res = await this.httpClient.exportPrivateKey(
          {
            privateKeyId,
            targetPublicKey,
            organizationId: organizationId,
          },
          stampWith,
        );
        if (!res.exportBundle) {
          throw new ZeroXKeyError(
            "No export bundle found in the response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }
        return res.exportBundle as ExportBundle;
      },
      {
        errorMessage: "Failed to export private key",
        errorCode: ZeroXKeyErrorCodes.EXPORT_PRIVATE_KEY_ERROR,
      },
    );
  };

  /**
   * Exports a wallet account as an encrypted bundle.
   *
   * - This function exports the specified wallet account as an encrypted bundle, suitable for backup or transfer.
   * - The exported bundle contains the wallet account's key material, encrypted to the provided target public key.
   * - If a targetPublicKey is provided, the bundle will be encrypted to that public key; otherwise, an error will be thrown.
   * - If an organizationId is provided, the wallet account will be exported under that sub-organization; otherwise, the current session's organizationId is used.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.address - address of the wallet account to export.
   * @param params.targetPublicKey - public key to encrypt the bundle to.
   * @param params.organizationId - organization ID to export the wallet account under a specific sub-organization.
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to an `ExportBundle` object containing the encrypted wallet account and metadata.
   * @throws {ZeroXKeyError} If there is no active session, if the targetPublicKey is missing, or if there is an error exporting the wallet account.
   *
   */
  exportWalletAccount = async (
    params: ExportWalletAccountParams,
  ): Promise<ExportBundle> => {
    const {
      address,
      targetPublicKey,
      stampWith = this.config.defaultStamperType,
      organizationId: organizationIdFromParams,
    } = params;

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = organizationIdFromParams || session?.organizationId;
    if (!organizationId) {
      throw new ZeroXKeyError(
        "Organization ID must be provided to export wallet account",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const res = await this.httpClient.exportWalletAccount(
          {
            address,
            targetPublicKey,
            organizationId: organizationId,
          },
          stampWith,
        );
        if (!res.exportBundle) {
          throw new ZeroXKeyError(
            "No export bundle found in the response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }
        return res.exportBundle as ExportBundle;
      },
      {
        errorMessage: "Failed to export wallet account",
        errorCode: ZeroXKeyErrorCodes.EXPORT_WALLET_ACCOUNT_ERROR,
      },
    );
  };

  /**
   * Imports a wallet from an encrypted bundle.
   *
   * - This function imports a wallet using the provided encrypted bundle and creates accounts based on the provided parameters.
   * - If a userId is provided, the wallet will be imported for that specific user; otherwise, it uses the current session's userId.
   * - If an accounts array is provided, those accounts will be created in the imported wallet; otherwise, default Ethereum and Solana accounts will be created.
   * - The encrypted bundle MUST be encrypted to
   * - Automatically ensures an active session exists before making the request.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.encryptedBundle - encrypted bundle containing the wallet seed phrase and metadata.
   * @param params.walletName - name of the wallet to create upon import.
   * @param params.accounts - array of account parameters to create in the imported wallet (defaults to standard Ethereum and Solana accounts).
   * @param params.organizationId - organization ID to import the wallet under a specific sub-organization (wallet will be associated with the sub-organization).
   * @param params.userId - user ID to import the wallet for a specific user (defaults to the current session's userId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to the ID of the imported wallet.
   * @throws {ZeroXKeyError} If there is no active session, if the encrypted bundle is invalid, or if there is an error importing the wallet.
   */
  importWallet = async (params: ImportWalletParams): Promise<string> => {
    const {
      encryptedBundle,
      accounts,
      walletName,
      organizationId: organizationIdFromParams,
      userId: userIdFromParams,
      stampWith = this.config.defaultStamperType,
    } = params;

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = organizationIdFromParams || session?.organizationId;
    if (!organizationId) {
      throw new ZeroXKeyError(
        "Organization ID must be provided to import wallet",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    const userId = userIdFromParams || session?.userId;
    if (!userId) {
      throw new ZeroXKeyError(
        "User ID must be provided to import wallet",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const res = await this.httpClient.importWallet(
          {
            organizationId: organizationId,
            userId: userId,
            encryptedBundle,
            walletName,
            accounts: accounts || [
              ...DEFAULT_ETHEREUM_ACCOUNTS,
              ...DEFAULT_SOLANA_ACCOUNTS,
            ],
          },
          stampWith,
        );

        if (!res || !res.walletId) {
          throw new ZeroXKeyError(
            "No wallet ID found in the import response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }
        return res.walletId;
      },
      {
        errorMessage: "Failed to import wallet",
        errorCode: ZeroXKeyErrorCodes.IMPORT_WALLET_ERROR,
        customErrorsByMessages: {
          "invalid mnemonic": {
            message: "Invalid mnemonic input",
            code: ZeroXKeyErrorCodes.BAD_REQUEST,
          },
        },
      },
    );
  };

  /**
   * Imports a private key from an encrypted bundle.
   *
   * - This function imports a private key using the provided encrypted bundle.
   * - If a userId is provided, the private key will be imported for that specific user; otherwise, it uses the current session's userId.
   * - Requires address formats to
   * - Automatically infers the cryptographic curve used to generate the private key based on the address format (can be optionally overriden if needed).
   * - The encrypted bundle MUST be encrypted to ensure security.
   * - Automatically ensures an active session exists before making the request.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.encryptedBundle - encrypted bundle containing the private key key material and metadata.
   * @param params.privateKeyName - name of the private key to create upon import.
   * @param params.curve - the cryptographic curve used to generate a given private key
   * @param params.addressFormat - address format of the private key to import.
   * @param params.organizationId - organization ID to import the private key under a specific sub-organization (private key will be associated with the sub-organization).
   * @param params.userId - user ID to import the wallet for a specific user (defaults to the current session's userId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to the ID of the imported wallet.
   * @throws {ZeroXKeyError} If there is no active session, if the encrypted bundle is invalid, or if there is an error importing the wallet.
   */
  importPrivateKey = async (
    params: ImportPrivateKeyParams,
  ): Promise<string> => {
    const {
      encryptedBundle,
      privateKeyName,
      addressFormats,
      curve,
      organizationId: organizationIdFromParams,
      userId: userIdFromParams,
      stampWith = this.config.defaultStamperType,
    } = params;

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = organizationIdFromParams || session?.organizationId;
    if (!organizationId) {
      throw new ZeroXKeyError(
        "Organization ID must be provided to import private key",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    const userId = userIdFromParams || session?.userId;
    if (!userId) {
      throw new ZeroXKeyError(
        "User ID must be provided to import private key",
        ZeroXKeyErrorCodes.INVALID_REQUEST,
      );
    }

    return withZeroXKeyErrorHandling(
      async () => {
        const res = await this.httpClient.importPrivateKey(
          {
            organizationId,
            userId,
            encryptedBundle,
            privateKeyName,
            curve,
            addressFormats,
          },
          stampWith,
        );

        if (!res || !res.privateKeyId) {
          throw new ZeroXKeyError(
            "No wallet ID found in the import response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }
        return res.privateKeyId;
      },
      {
        errorMessage: "Failed to import wallet",
        errorCode: ZeroXKeyErrorCodes.IMPORT_WALLET_ERROR,
        customErrorsByMessages: {
          "invalid mnemonic": {
            message: "Invalid mnemonic input",
            code: ZeroXKeyErrorCodes.BAD_REQUEST,
          },
        },
      },
    );
  };

  /**
   * Deletes the current sub-organization (sub-org) for the active session.
   *
   * - This function deletes the sub-organization associated with the current active session.
   * - By default, the deletion will fail if any wallets associated with the sub-organization have not been exported.
   * - If `deleteWithoutExport` is set to true, the sub-organization will be deleted even if its wallets have not been exported (potentially resulting in loss of access to those wallets).
   * - Requires an active session; otherwise, an error is thrown.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.deleteWithoutExport - flag to delete the sub-organization without requiring all wallets to be exported first (defaults to false).
   * @param params.organizationId - organization ID to delete a specific sub-organization (defaults to the current session's organizationId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper.
   * @returns A promise that resolves to a `TDeleteSubOrganizationResponse` object containing the result of the deletion.
   * @throws {ZeroXKeyError} If there is no active session or if there is an error deleting the sub-organization.
   */
  deleteSubOrganization = async (
    params?: DeleteSubOrganizationParams,
  ): Promise<TDeleteSubOrganizationResponse> => {
    const {
      deleteWithoutExport = false,
      organizationId: organizationIdFromParams,
      stampWith = this.config.defaultStamperType,
    } = params || {};

    const session = await getActiveSessionOrThrowIfRequired(
      stampWith,
      this.storageManager.getActiveSession,
    );

    const organizationId = organizationIdFromParams || session?.organizationId;

    return withZeroXKeyErrorHandling(
      async () => {
        return await this.httpClient.deleteSubOrganization(
          { deleteWithoutExport, ...(organizationId && { organizationId }) },
          stampWith,
        );
      },
      {
        errorMessage: "Failed to delete sub-organization",
        errorCode: ZeroXKeyErrorCodes.DELETE_SUB_ORGANIZATION_ERROR,
      },
    );
  };

  /**
   * Stores a session token and updates the session associated with the specified session key, or by default the active session.
   *
   * - This function parses and stores a signed JWT session token in local storage, associating it with the given session key.
   * - If a sessionKey is provided, the session will be stored under that key; otherwise, it will use the default session key.
   * - Does not infer API key ownership or remove API key pairs. Keys can be pending or owned by an in-flight callback even when absent from the session index.
   *
   * @param params.sessionToken - JWT session token to store.
   * @param params.sessionKey - session key to store the session under (defaults to the default session key).
   * @returns A promise that resolves when the session is successfully stored.
   * @throws {ZeroXKeyError} If there is an error storing the session.
   */
  storeSession = async (params: StoreSessionParams): Promise<void> => {
    const { sessionToken, sessionKey = SessionKey.DefaultSessionkey } = params;
    if (!sessionToken) return;

    return withZeroXKeyErrorHandling(
      async () => {
        await this.commitAuthMutation(() =>
          this.storageManager.storeSession(sessionToken, sessionKey),
        );
      },
      {
        errorMessage: "Failed to store session",
        errorCode: ZeroXKeyErrorCodes.STORE_SESSION_ERROR,
      },
    );
  };

  /**
   * Clears the session associated with the specified session key, or the active session by default.
   *
   * - This function deletes the session from storage. Target-bound Web sessions
   *   retain their key pair until a safe cross-database cleanup is available.
   * - If a sessionKey is provided, it will clear the session under that key; otherwise, it will clear the default (active) session.
   * - Legacy storage also deletes the corresponding API key pair.
   * - Throws an error if the session does not exist or if there is an error during the clearing process.
   *
   * @param params.sessionKey - session key to clear the session under (defaults to the default session key).
   * @returns A promise that resolves when the session is successfully cleared.
   * @throws {ZeroXKeyError} If the session does not exist or if there is an error clearing the session.
   */
  clearSession = async (params?: ClearSessionParams): Promise<void> => {
    const { sessionKey = SessionKey.DefaultSessionkey } = params || {};
    return withZeroXKeyErrorHandling(
      async () => {
        const session = await this.storageManager.getSession(sessionKey);
        if (!session) {
          throw new ZeroXKeyError(
            `No session found with key: ${sessionKey}`,
            ZeroXKeyErrorCodes.NOT_FOUND,
          );
        }
        await this.commitAuthMutation(async () => {
          const current = await this.storageManager.getSession(sessionKey);
          if (
            !current ||
            current.token !== session.token ||
            current.publicKey !== session.publicKey
          )
            return;
          await this.storageManager.clearSession(sessionKey);
          // Bound session records and API keypairs live in separate IDB databases.
          // A second tab can reuse the key before this deletion, so retain it.
          if (
            session.publicKey &&
            !this.storageManager.retainsKeyPairOnClear?.()
          ) {
            await this.apiKeyStamper?.deleteKeyPair(session.publicKey);
          }
        });
      },
      {
        errorMessage: "Failed to delete session",
        errorCode: ZeroXKeyErrorCodes.CLEAR_SESSION_ERROR,
      },
    );
  };

  /**
   * Clears all sessions and resets the active session state.
   *
   * - This function clears sessions visible to this client. Target-bound Web
   *   sessions retain key pairs and do not enumerate legacy or other targets.
   * - Iterates through all stored session keys, clearing each session and deleting its corresponding API key pair.
   * - After clearing, this client has no active session.
   * - Throws an error if no sessions exist or if there is an error during the clearing process.
   *
   * @returns A promise that resolves when all sessions are successfully cleared.
   * @throws {ZeroXKeyError} If no sessions exist or if there is an error clearing all sessions.
   */
  clearAllSessions = async (): Promise<void> => {
    return withZeroXKeyErrorHandling(
      async () => {
        const sessionKeys = await this.storageManager.listSessionKeys();
        if (sessionKeys.length === 0) return;
        for (const sessionKey of sessionKeys) {
          await this.clearSession({ sessionKey });
        }
      },
      {
        errorMessage: "Failed to clear all sessions",
        errorCode: ZeroXKeyErrorCodes.CLEAR_ALL_SESSIONS_ERROR,
      },
    );
  };

  /**
   * Refreshes the session associated with the specified session key, or the active session by default.
   *
   * - This function refreshes the session and updates the session token and key pair associated with the given session key.
   * - If a sessionKey is provided, it will refresh the session under that key; otherwise, it will use the current active session key.
   * - Optionally allows specifying a new expiration time for the session, a custom public key, and whether to invalidate the existing session after refreshing.
   * - Makes a request to the 0xkey API to stamp a new login and stores the refreshed session token.
   * - Automatically manages key pair cleanup and session storage to ensure consistency.
   * - Optionally allows stamping the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   *
   * @param params.sessionKey - session key to refresh the session under (defaults to the active session key).
   * @param params.expirationSeconds - expiration time in seconds for the refreshed session (defaults to the configured default).
   * @param params.publicKey - public key to use for the refreshed session (if not provided, a new key pair will be generated).
   * @param params.invalidateExisitng - flag to invalidate the existing session before refreshing (defaults to false).
   * @param params.stampWith - parameter to stamp the request with a specific stamper.
   * @returns A promise that resolves to a `TStampLoginResponse` object containing the refreshed session details.
   * @throws {ZeroXKeyError} If the session key does not exist, if there is no active session, or if there is an error refreshing the session.
   */
  refreshSession = async (
    params?: RefreshSessionParams,
  ): Promise<TStampLoginResponse | undefined> => {
    const {
      sessionKey = await this.storageManager.getActiveSessionKey(),
      expirationSeconds = DEFAULT_SESSION_EXPIRATION_IN_SECONDS,
      publicKey,
      stampWith = this.config.defaultStamperType,
      invalidateExisitng = false,
    } = params || {};
    if (!sessionKey) {
      throw new ZeroXKeyError(
        "No session key provided or active session to refresh session",
        ZeroXKeyErrorCodes.NO_SESSION_FOUND,
      );
    }
    const session = await this.getSession({
      sessionKey: sessionKey,
    });
    if (!session) {
      throw new ZeroXKeyError(
        `No active session found: ${sessionKey}`,
        ZeroXKeyErrorCodes.NO_SESSION_FOUND,
      );
    }

    if (!this.httpClient) {
      throw new ZeroXKeyError(
        "HTTP client is not initialized. Please initialize the client before refreshing the session.",
        ZeroXKeyErrorCodes.CLIENT_NOT_INITIALIZED,
      );
    }

    let keyPair: string | undefined;
    return withZeroXKeyErrorHandling(
      async () => {
        keyPair = publicKey ?? (await this.apiKeyStamper?.createKeyPair());
        if (!keyPair) {
          throw new ZeroXKeyError(
            "Failed to create new key pair.",
            ZeroXKeyErrorCodes.INTERNAL_ERROR,
          );
        }
        const res = await this.httpClient.stampLogin(
          {
            publicKey: keyPair,
            expirationSeconds,
            invalidateExisting: invalidateExisitng,
          },
          stampWith,
        );

        if (!res || !res.session) {
          throw new ZeroXKeyError(
            "No session found in the refresh response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }

        await this.storeSession({
          sessionToken: res.session,
          ...(sessionKey && { sessionKey }),
        });
        return res;
      },
      {
        errorMessage: "Failed to refresh session",
        errorCode: ZeroXKeyErrorCodes.REFRESH_SESSION_ERROR,
      },
    );
  };

  /**
   * Retrieves the session associated with the specified session key, or the active session by default.
   *
   * - This function retrieves the session object from storage, using the provided session key or, if not specified, the current active session key.
   * - If no session key is provided and there is no active session, it returns undefined.
   * - Returns the session details, including public key, organization ID, user ID, and expiration.
   *
   * @param params.sessionKey - session key to retrieve a specific session (defaults to the current active session key).
   * @returns A promise that resolves to a `Session` object containing the session details, or undefined if not found.
   * @throws {ZeroXKeyError} If there is an error retrieving the session from storage.
   */
  getSession = async (
    params?: GetSessionParams,
  ): Promise<Session | undefined> => {
    return withZeroXKeyErrorHandling(
      async () => {
        const { sessionKey = await this.storageManager.getActiveSessionKey() } =
          params || {};
        return this.storageManager.getSession(sessionKey);
      },
      {
        errorMessage: "Failed to get session with key " + params?.sessionKey,
        errorCode: ZeroXKeyErrorCodes.GET_SESSION_ERROR,
      },
    );
  };

  /**
   * Retrieves all sessions stored in persistent storage.
   *
   * - This function fetches all session objects currently stored by the client, including those that are not active.
   * - Returns a record mapping each session key to its corresponding `Session` object.
   * - Useful for session management, auditing, or displaying all available sessions to the user.
   * - Automatically skips any session keys that do not have a valid session object.
   *
   * @returns A promise that resolves to a record of session keys and their corresponding `Session` objects, or `undefined` if no sessions exist.
   * @throws {ZeroXKeyError} If there is an error retrieving sessions from storage.
   */
  getAllSessions = async (): Promise<Record<string, Session> | undefined> => {
    return withZeroXKeyErrorHandling(
      async () => {
        const sessionKeys = await this.storageManager.listSessionKeys();
        if (!sessionKeys || sessionKeys.length === 0) {
          return undefined;
        }
        const sessions: Record<string, Session> = {};
        for (const sessionKey of sessionKeys) {
          const session = await this.storageManager.getSession(sessionKey);
          if (session) {
            sessions[sessionKey] = session;
          }
        }
        return sessions || undefined;
      },
      {
        errorMessage: "Failed to get all sessions",
        errorCode: ZeroXKeyErrorCodes.GET_ALL_SESSIONS_ERROR,
      },
    );
  };

  /**
   * Sets the active session to the specified session key.
   *
   * - This function updates the `activeSessionKey` in persistent storage to the specified session key.
   * - Ensures that subsequent operations use the session associated with this key as the active session.
   * - Does not validate whether the session key exists or is valid; it simply updates the pointer.
   * - Useful for switching between multiple stored sessions or restoring a previous session context.
   *
   * @param params.sessionKey - session key to set as the active session.
   * @returns A promise that resolves when the active session key is successfully set.
   * @throws {ZeroXKeyError} If the client is not initialized or if there is an error setting the active session key.
   */
  setActiveSession = async (params: SetActiveSessionParams): Promise<void> => {
    const { sessionKey } = params;
    return withZeroXKeyErrorHandling(
      async () => {
        await this.commitAuthMutation(() =>
          this.storageManager.setActiveSessionKey(sessionKey),
        );
      },
      {
        errorMessage: "Failed to set active session",
        errorCode: ZeroXKeyErrorCodes.SET_ACTIVE_SESSION_ERROR,
      },
    );
  };

  /**
   * Retrieves the active session key currently set in persistent storage.
   *
   * - This function fetches the session key that is currently marked as active in the client's persistent storage.
   * - The active session key determines which session is used for all session-dependent operations.
   * - If no active session key is set, returns `undefined`.
   * - Useful for determining which session is currently in use, especially when managing multiple sessions.
   *
   * @returns A promise that resolves to the active session key as a string, or `undefined` if no active session is set.
   * @throws {ZeroXKeyError} If there is an error retrieving the active session key from storage.
   */
  getActiveSessionKey = async (): Promise<string | undefined> => {
    return withZeroXKeyErrorHandling(
      async () => {
        return await this.storageManager.getActiveSessionKey();
      },
      {
        errorMessage: "Failed to get active session key",
        errorCode: ZeroXKeyErrorCodes.GET_ACTIVE_SESSION_KEY_ERROR,
      },
    );
  };

  /**
   * @deprecated This method is a conservative no-op. Absence from the session index does not prove that a key is unused: it may be pending or owned by an in-flight callback.
   *
   * This compatibility method does not perform the separately delivered one-time
   * upgrade migration and is not a future garbage-collection mechanism.
   */
  clearUnusedKeyPairs = async (): Promise<void> => {
    return Promise.resolve();
  };

  /**
   * Discards one freshly created API key pair that is still exclusively owned by
   * the calling internal lifecycle. Do not call this after handing the key to
   * completion, a callback, or MFA processing.
   *
   * This performs exact current-namespace deletion only. It does not scan keys or
   * infer ownership from session-index absence.
   *
   * @internal
   */
  discardUncommittedApiKeyPair = async (publicKey: string): Promise<void> => {
    if (!publicKey.trim()) {
      throw new ZeroXKeyError(
        "Public key must be provided to discard an uncommitted API key pair.",
        ZeroXKeyErrorCodes.MISSING_PARAMS,
      );
    }

    if (!this.apiKeyStamper) {
      throw new ZeroXKeyError(
        "API Key Stamper is not initialized.",
        ZeroXKeyErrorCodes.CLIENT_NOT_INITIALIZED,
      );
    }

    await this.apiKeyStamper.deleteKeyPair(publicKey, {
      legacyFallback: false,
    });
  };

  /**
   * Creates a new API key pair and returns the public key.
   *
   * - This function generates a new API key pair and stores it in the underlying key store (IndexedDB).
   * - If an external key pair is provided, it will use that key pair for creation instead of generating a new one.
   * - If `storeOverride` is set to true, the generated or provided public key will be set as the override key in the API key stamper, making it the active key for subsequent signing operations.
   * - Ensures the API key stamper is initialized before proceeding.
   * - Handles both native CryptoKeyPair objects and raw key material.
   *
   * @param params.externalKeyPair - An externally generated key pair (either a CryptoKeyPair or an object with publicKey/privateKey strings) to use instead of generating a new one.
   * @param params.storeOverride - If true, sets the generated or provided public key as the override key in the API key stamper (defaults to false).
   * @return A promise that resolves to the public key of the created or provided API key pair as a string.
   * @throws {ZeroXKeyError} If the API key stamper is not initialized or if there is an error during key pair creation or storage.
   */
  createApiKeyPair = async (
    params?: CreateApiKeyPairParams,
  ): Promise<string> => {
    return withZeroXKeyErrorHandling(
      async () => {
        const externalKeyPair = params?.externalKeyPair;
        const storeOverride = params?.storeOverride ?? false;

        if (!this.apiKeyStamper) {
          throw new ZeroXKeyError(
            "API Key Stamper is not initialized.",
            ZeroXKeyErrorCodes.INTERNAL_ERROR,
          );
        }
        const publicKey = await this.apiKeyStamper.createKeyPair(
          externalKeyPair ? externalKeyPair : undefined,
        );

        if (storeOverride && publicKey) {
          this.apiKeyStamper.setTemporaryPublicKey(publicKey);
        }

        return publicKey;
      },
      {
        errorMessage: "Failed to create API key pair",
        errorCode: ZeroXKeyErrorCodes.CREATE_API_KEY_PAIR_ERROR,
      },
    );
  };

  /**
   * Fetches the WalletKit proxy authentication configuration from the auth proxy.
   *
   * - This function makes a request to the 0xkey auth proxy to retrieve the current WalletKit configuration,
   *   including supported authentication methods, OAuth providers, and any custom proxy settings.
   * - Useful for dynamically configuring the client UI or authentication flows based on the proxy's capabilities.
   * - Ensures that the client is aware of the latest proxy-side configuration, which may affect available login/signup options.
   *
   * @returns A promise that resolves to a `ProxyTGetWalletKitConfigResponse` object containing the proxy authentication configuration.
   * @throws {ZeroXKeyError} If there is an error retrieving the proxy authentication configuration from the auth proxy.
   */
  getProxyAuthConfig = async (): Promise<ProxyTGetWalletKitConfigResponse> => {
    return withZeroXKeyErrorHandling(
      async () => {
        const res = await this.httpClient.proxyGetWalletKitConfig({});

        if (!res) {
          throw new ZeroXKeyError(
            `Failed to fetch auth proxy config`,
            ZeroXKeyErrorCodes.GET_PROXY_AUTH_CONFIG_ERROR,
          );
        }

        return res;
      },
      {
        errorMessage: "Failed to get auth proxy config",
        errorCode: ZeroXKeyErrorCodes.GET_PROXY_AUTH_CONFIG_ERROR,
      },
    );
  };

  /**
   * Fetches the boot proof for a given app proof.
   *
   * - This function is idempotent: multiple calls with the same `app proof` will always return the boot proof.
   * - Attempts to find the boot proof for the given app proof.
   * - If a boot proof is found, it is returned as is.
   * - If no boot proof is found, an error is thrown.
   *
   * @param params.appProof - the app proof for which the boot proof is being fetched.
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to the {@link v1BootProof} associated with the given app proof.
   * @throws {ZeroXKeyError} If there is no active session, if the input is invalid, or if boot proof retrieval fails.
   */
  fetchBootProofForAppProof = async (
    params: FetchBootProofForAppProofParams,
  ): Promise<v1BootProof> => {
    const {
      appProof,
      stampWith = this.config.defaultStamperType,
      organizationId: organizationIdFromParams,
    } = params;

    return withZeroXKeyErrorHandling(
      async () => {
        const session = await getActiveSessionOrThrowIfRequired(
          stampWith,
          this.storageManager.getActiveSession,
        );

        const organizationId =
          organizationIdFromParams || session?.organizationId;
        if (!organizationId) {
          throw new ZeroXKeyError(
            "Organization ID is required to fetch a Boot Proof.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        // validate their input
        if (appProof === null || appProof?.publicKey === null) {
          throw new ZeroXKeyError(
            "'appProof' is required and cannot be empty.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }
        const ephemeralKey = appProof!.publicKey!;

        const bootProofResponse = await this.httpClient.getBootProof(
          {
            organizationId,
            ephemeralKey,
          },
          stampWith,
        );
        if (!bootProofResponse || !bootProofResponse.bootProof) {
          throw new ZeroXKeyError(
            "No boot proof found in the response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }
        return bootProofResponse.bootProof;
      },
      {
        errorMessage: "Failed to get boot proof for app proof",
        errorCode: ZeroXKeyErrorCodes.FETCH_BOOT_PROOF_ERROR,
      },
    );
  };

  /**
   * Verifies a list of app proofs against their corresponding boot proofs.
   *
   * - This function iterates through each provided app proof, fetches the corresponding boot proof, and verifies the app proof against the boot proof.
   * - If any app proof fails verification, an error is thrown.
   * @param params.appProofs - the app proofs to verify.
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves when all app proofs have been successfully verified.
   * @throws {ZeroXKeyError} If there is no active session, if the input is invalid, or if verification fails.
   */
  verifyAppProofs = async (params: VerifyAppProofsParams): Promise<void> => {
    const {
      appProofs,
      stampWith = this.config.defaultStamperType,
      organizationId: organizationIdFromParams,
      anchor,
    } = params;

    return withZeroXKeyErrorHandling(
      async () => {
        const session = await getActiveSessionOrThrowIfRequired(
          stampWith,
          this.storageManager.getActiveSession,
        );

        const organizationId =
          organizationIdFromParams || session?.organizationId;
        if (!organizationId) {
          throw new ZeroXKeyError(
            "Organization ID is required to verify app proofs.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        if (!appProofs || appProofs.length === 0) {
          throw new ZeroXKeyError(
            "'appProofs' is required and cannot be empty.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        let lastPublicKey: string | undefined;
        let lastBootProof: v1BootProof | undefined;

        for (const appProof of appProofs) {
          if (!appProof.publicKey) {
            throw new ZeroXKeyError(
              "App proof publicKey is missing.",
              ZeroXKeyErrorCodes.INVALID_REQUEST,
            );
          }

          let bootProof: v1BootProof;
          if (appProof.publicKey === lastPublicKey && lastBootProof) {
            bootProof = lastBootProof;
          } else {
            bootProof = await this.fetchBootProofForAppProof({
              appProof,
              organizationId,
              stampWith,
            });

            lastPublicKey = appProof.publicKey;
            lastBootProof = bootProof;
          }

          await verify(appProof, bootProof, anchor); // throws if invalid
        }
      },
      {
        errorMessage: "Failed to verify app proofs",
        errorCode: ZeroXKeyErrorCodes.VERIFY_APP_PROOFS_ERROR,
      },
    );
  };

  /**
   * Fetches the latest boot proof for a live enclave app.
   *
   * Unlike {@link fetchBootProofForAppProof}, this is not tied to a specific
   * app proof/ephemeral key — it returns whatever the coordinator most
   * recently observed for the named enclave app (e.g. `"signer"`), which is
   * useful for standalone remote-attestation checks independent of any
   * particular app proof.
   *
   * @param params.appName - name of the enclave app (e.g. "signer", "policy-engine").
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @returns A promise that resolves to the latest {@link v1BootProof} for the given app.
   * @throws {ZeroXKeyError} If there is no active session, if the input is invalid, or if boot proof retrieval fails.
   */
  fetchLatestBootProof = async (
    params: FetchLatestBootProofParams,
  ): Promise<v1BootProof> => {
    const {
      appName,
      stampWith = this.config.defaultStamperType,
      organizationId: organizationIdFromParams,
    } = params;

    return withZeroXKeyErrorHandling(
      async () => {
        const session = await getActiveSessionOrThrowIfRequired(
          stampWith,
          this.storageManager.getActiveSession,
        );

        const organizationId =
          organizationIdFromParams || session?.organizationId;
        if (!organizationId) {
          throw new ZeroXKeyError(
            "Organization ID is required to fetch the latest Boot Proof.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        if (!appName) {
          throw new ZeroXKeyError(
            "'appName' is required and cannot be empty.",
            ZeroXKeyErrorCodes.INVALID_REQUEST,
          );
        }

        const bootProofResponse = await this.httpClient.getLatestBootProof(
          {
            organizationId,
            appName,
          },
          stampWith,
        );
        if (!bootProofResponse || !bootProofResponse.bootProof) {
          throw new ZeroXKeyError(
            "No boot proof found in the response",
            ZeroXKeyErrorCodes.BAD_RESPONSE,
          );
        }
        return bootProofResponse.bootProof;
      },
      {
        errorMessage: "Failed to get the latest boot proof",
        errorCode: ZeroXKeyErrorCodes.FETCH_LATEST_BOOT_PROOF_ERROR,
      },
    );
  };

  /**
   * Fetches and verifies the latest boot proof for a live enclave app,
   * proving that the pivot binary it's currently running matches a manifest
   * approved by 0xkey's quorum multi-sig — independent of any app proof.
   *
   * See {@link verifyBootProof} (from `@0xkey-io/crypto`) for the full list
   * of checks performed (AWS Nitro attestation chain, manifest/user_data
   * binding, PCR measurements, and quorum approval signatures).
   *
   * @param params.appName - name of the enclave app (e.g. "signer", "policy-engine").
   * @param params.organizationId - organization ID to specify the sub-organization (defaults to the current session's organizationId).
   * @param params.stampWith - parameter to stamp the request with a specific stamper (StamperType.Passkey, StamperType.ApiKey, or StamperType.Wallet).
   * @param params.anchor - quorum trust anchor to verify approvals against (defaults to 0xkey's pinned production quorum).
   * @returns A promise that resolves to the decoded, verified manifest envelope (including the live pivot binary hash).
   * @throws {ZeroXKeyError} If there is no active session, if the input is invalid, if boot proof retrieval fails, or if verification fails.
   */
  verifyLatestBootProof = async (
    params: VerifyLatestBootProofParams,
  ): Promise<ParsedManifestEnvelope> => {
    const { appName, organizationId, stampWith, anchor } = params;

    return withZeroXKeyErrorHandling(
      async () => {
        const bootProof = await this.fetchLatestBootProof({
          appName,
          ...(organizationId && { organizationId }),
          ...(stampWith && { stampWith }),
        });

        return await verifyBootProof(bootProof, anchor); // throws if invalid
      },
      {
        errorMessage: "Failed to verify the latest boot proof",
        errorCode: ZeroXKeyErrorCodes.VERIFY_LATEST_BOOT_PROOF_ERROR,
      },
    );
  };
}
