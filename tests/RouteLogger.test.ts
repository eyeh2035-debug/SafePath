import { describe, expect, it, vi, beforeEach } from "vitest";

// Interfaces for type safety
interface ClarityResponse<T> {
  ok: boolean;
  value: T | number; // number for error codes
}

interface RouteRecord {
  creator: string;
  geoHash: Uint8Array; // Represent buff as Uint8Array
  description: string;
  timestamp: number;
  active: boolean;
  version: number;
  metadata: string;
}

interface RouteVersionRecord {
  geoHash: Uint8Array;
  description: string;
  timestamp: number;
  updater: string;
  notes: string;
}

interface RouteCategoryRecord {
  category: string;
  tags: string[];
}

interface RouteVerificationRecord {
  verifiers: string[];
  verificationCount: number;
  lastVerified: number;
}

interface AuthorizedLoggerRecord {
  authorized: boolean;
  addedAt: number;
}

interface ContractState {
  routes: Map<number, RouteRecord>;
  routeVersions: Map<string, RouteVersionRecord>; // Key as `${routeId}-${version}`
  routeCategories: Map<number, RouteCategoryRecord>;
  routeVerifications: Map<number, RouteVerificationRecord>;
  authorizedLoggers: Map<string, AuthorizedLoggerRecord>;
  contractPaused: boolean;
  contractAdmin: string;
  routeCounter: number;
  blockHeight: number; // Mock block height
}

// Helper to create buff-like Uint8Array
function createBuff(length: number): Uint8Array {
  return new Uint8Array(length).fill(0);
}

// Mock contract implementation
class RouteLoggerMock {
  private state: ContractState = {
    routes: new Map(),
    routeVersions: new Map(),
    routeCategories: new Map(),
    routeVerifications: new Map(),
    authorizedLoggers: new Map([["deployer", { authorized: true, addedAt: 0 }]]),
    contractPaused: false,
    contractAdmin: "deployer",
    routeCounter: 0,
    blockHeight: 1000, // Starting mock block height
  };

  private ERR_UNAUTHORIZED = 100;
  private ERR_INVALID_HASH = 101;
  private ERR_DUPLICATE_ROUTE = 102;
  private ERR_INVALID_DESCRIPTION = 103;
  private ERR_ROUTE_NOT_FOUND = 104;
  private ERR_VERSION_MISMATCH = 105;
  private ERR_PAUSED = 106;
  private ERR_INVALID_TAG = 107;
  private ERR_TOO_MANY_TAGS = 108;
  private ERR_INVALID_CATEGORY = 109;
  private ERR_ALREADY_VERIFIED = 110;
  private ERR_INVALID_VERIFIER = 111;
  private ERR_METADATA_TOO_LONG = 112;

  private MAX_DESCRIPTION_LEN = 500;
  private MAX_TAGS = 10;
  private MAX_TAG_LEN = 50;
  private MAX_CATEGORY_LEN = 100;
  private MAX_METADATA_LEN = 1000;

  // Simulate block height increment
  private incrementBlockHeight() {
    this.state.blockHeight += 1;
  }

  pauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.contractAdmin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.contractPaused = true;
    return { ok: true, value: true };
  }

  unpauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.contractAdmin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.contractPaused = false;
    return { ok: true, value: true };
  }

  addAuthorizedLogger(caller: string, logger: string): ClarityResponse<boolean> {
    if (caller !== this.state.contractAdmin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.authorizedLoggers.set(logger, { authorized: true, addedAt: this.state.blockHeight });
    return { ok: true, value: true };
  }

  removeAuthorizedLogger(caller: string, logger: string): ClarityResponse<boolean> {
    if (caller !== this.state.contractAdmin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.authorizedLoggers.set(logger, { authorized: false, addedAt: this.state.blockHeight });
    return { ok: true, value: true };
  }

  logNewRoute(caller: string, geoHash: Uint8Array, description: string, metadata: string): ClarityResponse<number> {
    if (this.state.contractPaused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    if (!this.state.authorizedLoggers.get(caller)?.authorized && caller !== this.state.contractAdmin) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    if (geoHash.length !== 32) {
      return { ok: false, value: this.ERR_INVALID_HASH };
    }
    if (description.length > this.MAX_DESCRIPTION_LEN) {
      return { ok: false, value: this.ERR_INVALID_DESCRIPTION };
    }
    if (metadata.length > this.MAX_METADATA_LEN) {
      return { ok: false, value: this.ERR_METADATA_TOO_LONG };
    }
    this.incrementBlockHeight();
    const routeId = ++this.state.routeCounter;
    this.state.routes.set(routeId, {
      creator: caller,
      geoHash,
      description,
      timestamp: this.state.blockHeight,
      active: true,
      version: 1,
      metadata,
    });
    return { ok: true, value: routeId };
  }

  updateRouteVersion(caller: string, routeId: number, newGeoHash: Uint8Array, newDescription: string, notes: string): ClarityResponse<number> {
    if (this.state.contractPaused) {
      return { ok: false, value: this.ERR_PAUSED };
    }
    const currentRoute = this.state.routes.get(routeId);
    if (!currentRoute) {
      return { ok: false, value: this.ERR_ROUTE_NOT_FOUND };
    }
    if (currentRoute.creator !== caller) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    if (newGeoHash.length !== 32) {
      return { ok: false, value: this.ERR_INVALID_HASH };
    }
    if (newDescription.length > this.MAX_DESCRIPTION_LEN) {
      return { ok: false, value: this.ERR_INVALID_DESCRIPTION };
    }
    this.incrementBlockHeight();
    const newVersion = currentRoute.version + 1;
    const versionKey = `${routeId}-${newVersion}`;
    this.state.routeVersions.set(versionKey, {
      geoHash: newGeoHash,
      description: newDescription,
      timestamp: this.state.blockHeight,
      updater: caller,
      notes,
    });
    this.state.routes.set(routeId, {
      ...currentRoute,
      geoHash: newGeoHash,
      description: newDescription,
      timestamp: this.state.blockHeight,
      version: newVersion,
    });
    return { ok: true, value: newVersion };
  }

  addRouteCategory(caller: string, routeId: number, category: string, tags: string[]): ClarityResponse<boolean> {
    const currentRoute = this.state.routes.get(routeId);
    if (!currentRoute) {
      return { ok: false, value: this.ERR_ROUTE_NOT_FOUND };
    }
    if (currentRoute.creator !== caller) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    if (category.length > this.MAX_CATEGORY_LEN) {
      return { ok: false, value: this.ERR_INVALID_CATEGORY };
    }
    if (tags.length > this.MAX_TAGS) {
      return { ok: false, value: this.ERR_TOO_MANY_TAGS };
    }
    if (tags.some((tag) => tag.length > this.MAX_TAG_LEN)) {
      return { ok: false, value: this.ERR_INVALID_TAG };
    }
    this.state.routeCategories.set(routeId, { category, tags });
    return { ok: true, value: true };
  }

  verifyRoute(caller: string, routeId: number): ClarityResponse<boolean> {
    const verifications = this.state.routeVerifications.get(routeId) ?? {
      verifiers: [],
      verificationCount: 0,
      lastVerified: 0,
    };
    if (verifications.verifiers.includes(caller)) {
      return { ok: false, value: this.ERR_ALREADY_VERIFIED };
    }
    this.incrementBlockHeight();
    const newVerifiers = [...verifications.verifiers, caller];
    const newCount = verifications.verificationCount + 1;
    this.state.routeVerifications.set(routeId, {
      verifiers: newVerifiers,
      verificationCount: newCount,
      lastVerified: this.state.blockHeight,
    });
    return { ok: true, value: true };
  }

  deactivateRoute(caller: string, routeId: number): ClarityResponse<boolean> {
    const currentRoute = this.state.routes.get(routeId);
    if (!currentRoute) {
      return { ok: false, value: this.ERR_ROUTE_NOT_FOUND };
    }
    if (caller !== this.state.contractAdmin && currentRoute.creator !== caller) {
      return { ok: false, value: this.ERR_UNAUTHORIZED };
    }
    this.state.routes.set(routeId, { ...currentRoute, active: false });
    return { ok: true, value: true };
  }

  getRouteDetails(routeId: number): ClarityResponse<RouteRecord | null> {
    return { ok: true, value: this.state.routes.get(routeId) ?? null };
  }

  getRouteVersion(routeId: number, version: number): ClarityResponse<RouteVersionRecord | null> {
    const versionKey = `${routeId}-${version}`;
    return { ok: true, value: this.state.routeVersions.get(versionKey) ?? null };
  }

  getRouteCategory(routeId: number): ClarityResponse<RouteCategoryRecord | null> {
    return { ok: true, value: this.state.routeCategories.get(routeId) ?? null };
  }

  getRouteVerifications(routeId: number): ClarityResponse<RouteVerificationRecord | null> {
    return { ok: true, value: this.state.routeVerifications.get(routeId) ?? null };
  }

  isRouteActive(routeId: number): ClarityResponse<boolean> {
    const route = this.state.routes.get(routeId);
    return { ok: true, value: route ? route.active : false };
  }

  getNextRouteId(): ClarityResponse<number> {
    return { ok: true, value: this.state.routeCounter + 1 };
  }

  isLoggerAuthorized(logger: string): ClarityResponse<boolean> {
    return { ok: true, value: this.state.authorizedLoggers.get(logger)?.authorized ?? false };
  }

  getContractPaused(): ClarityResponse<boolean> {
    return { ok: true, value: this.state.contractPaused };
  }

  getContractAdmin(): ClarityResponse<string> {
    return { ok: true, value: this.state.contractAdmin };
  }
}

// Test setup
const accounts = {
  deployer: "deployer",
  logger: "wallet_1",
  user1: "wallet_2",
  user2: "wallet_3",
};

const mockGeoHash = new Uint8Array(32).fill(1); // Valid 32-byte buff

describe("RouteLogger Contract", () => {
  let contract: RouteLoggerMock;

  beforeEach(() => {
    contract = new RouteLoggerMock();
    vi.resetAllMocks();
  });

  it("should allow admin to add authorized logger", () => {
    const addLogger = contract.addAuthorizedLogger(accounts.deployer, accounts.logger);
    expect(addLogger).toEqual({ ok: true, value: true });

    const isAuthorized = contract.isLoggerAuthorized(accounts.logger);
    expect(isAuthorized).toEqual({ ok: true, value: true });
  });

  it("should prevent non-admin from adding authorized logger", () => {
    const addLogger = contract.addAuthorizedLogger(accounts.user1, accounts.logger);
    expect(addLogger).toEqual({ ok: false, value: 100 });
  });

  it("should allow authorized logger to log new route", () => {
    contract.addAuthorizedLogger(accounts.deployer, accounts.logger);

    const logResult = contract.logNewRoute(
      accounts.logger,
      mockGeoHash,
      "Safe path through city",
      '{"hazards": []}'
    );
    expect(logResult).toEqual({ ok: true, value: 1 });

    const details = contract.getRouteDetails(1);
    expect(details).toEqual({
      ok: true,
      value: expect.objectContaining({
        creator: accounts.logger,
        description: "Safe path through city",
        active: true,
        version: 1,
      }),
    });
  });

  it("should prevent unauthorized from logging route", () => {
    const logResult = contract.logNewRoute(
      accounts.user1,
      mockGeoHash,
      "Unauthorized path",
      '{}'
    );
    expect(logResult).toEqual({ ok: false, value: 100 });
  });

  it("should validate geo-hash length", () => {
    contract.addAuthorizedLogger(accounts.deployer, accounts.logger);

    const invalidHash = new Uint8Array(31);
    const logResult = contract.logNewRoute(
      accounts.logger,
      invalidHash,
      "Invalid hash",
      '{}'
    );
    expect(logResult).toEqual({ ok: false, value: 101 });
  });

  it("should allow creator to update route version", () => {
    contract.addAuthorizedLogger(accounts.deployer, accounts.logger);
    contract.logNewRoute(accounts.logger, mockGeoHash, "Initial path", '{}');

    const newGeoHash = new Uint8Array(32).fill(2);
    const updateResult = contract.updateRouteVersion(
      accounts.logger,
      1,
      newGeoHash,
      "Updated path",
      "Road cleared"
    );
    expect(updateResult).toEqual({ ok: true, value: 2 });

    const details = contract.getRouteDetails(1);
    expect(details).toEqual({
      ok: true,
      value: expect.objectContaining({
        description: "Updated path",
        version: 2,
      }),
    });

    const versionDetails = contract.getRouteVersion(1, 2);
    expect(versionDetails).toEqual({
      ok: true,
      value: expect.objectContaining({
        description: "Updated path",
        notes: "Road cleared",
      }),
    });
  });

  it("should prevent non-creator from updating route", () => {
    contract.addAuthorizedLogger(accounts.deployer, accounts.logger);
    contract.logNewRoute(accounts.logger, mockGeoHash, "Initial path", '{}');

    const updateResult = contract.updateRouteVersion(
      accounts.user1,
      1,
      mockGeoHash,
      "Unauthorized update",
      "No"
    );
    expect(updateResult).toEqual({ ok: false, value: 100 });
  });

  it("should add category and tags to route", () => {
    contract.addAuthorizedLogger(accounts.deployer, accounts.logger);
    contract.logNewRoute(accounts.logger, mockGeoHash, "Path", '{}');

    const addCategory = contract.addRouteCategory(
      accounts.logger,
      1,
      "urban",
      ["safe", "evac"]
    );
    expect(addCategory).toEqual({ ok: true, value: true });

    const category = contract.getRouteCategory(1);
    expect(category).toEqual({
      ok: true,
      value: { category: "urban", tags: ["safe", "evac"] },
    });
  });

  it("should prevent too many tags", () => {
    contract.addAuthorizedLogger(accounts.deployer, accounts.logger);
    contract.logNewRoute(accounts.logger, mockGeoHash, "Path", '{}');

    const tooManyTags = Array(11).fill("tag");
    const addCategory = contract.addRouteCategory(
      accounts.logger,
      1,
      "urban",
      tooManyTags
    );
    expect(addCategory).toEqual({ ok: false, value: 108 });
  });

  it("should allow verification of route", () => {
    contract.addAuthorizedLogger(accounts.deployer, accounts.logger);
    contract.logNewRoute(accounts.logger, mockGeoHash, "Path", '{}');

    const verifyResult = contract.verifyRoute(accounts.user1, 1);
    expect(verifyResult).toEqual({ ok: true, value: true });

    const verifications = contract.getRouteVerifications(1);
    expect(verifications).toEqual({
      ok: true,
      value: expect.objectContaining({
        verificationCount: 1,
        verifiers: [accounts.user1],
      }),
    });
  });

  it("should prevent duplicate verification", () => {
    contract.addAuthorizedLogger(accounts.deployer, accounts.logger);
    contract.logNewRoute(accounts.logger, mockGeoHash, "Path", '{}');
    contract.verifyRoute(accounts.user1, 1);

    const duplicateVerify = contract.verifyRoute(accounts.user1, 1);
    expect(duplicateVerify).toEqual({ ok: false, value: 110 });
  });

  it("should allow admin or creator to deactivate route", () => {
    contract.addAuthorizedLogger(accounts.deployer, accounts.logger);
    contract.logNewRoute(accounts.logger, mockGeoHash, "Path", '{}');

    const deactivate = contract.deactivateRoute(accounts.logger, 1);
    expect(deactivate).toEqual({ ok: true, value: true });

    const isActive = contract.isRouteActive(1);
    expect(isActive).toEqual({ ok: true, value: false });
  });

  it("should prevent non-authorized from deactivating", () => {
    contract.addAuthorizedLogger(accounts.deployer, accounts.logger);
    contract.logNewRoute(accounts.logger, mockGeoHash, "Path", '{}');

    const deactivate = contract.deactivateRoute(accounts.user1, 1);
    expect(deactivate).toEqual({ ok: false, value: 100 });
  });

  it("should pause and unpause contract", () => {
    const pause = contract.pauseContract(accounts.deployer);
    expect(pause).toEqual({ ok: true, value: true });
    expect(contract.getContractPaused()).toEqual({ ok: true, value: true });

    const logDuringPause = contract.logNewRoute(
      accounts.deployer,
      mockGeoHash,
      "Paused log",
      '{}'
    );
    expect(logDuringPause).toEqual({ ok: false, value: 106 });

    const unpause = contract.unpauseContract(accounts.deployer);
    expect(unpause).toEqual({ ok: true, value: true });
    expect(contract.getContractPaused()).toEqual({ ok: true, value: false });
  });

  it("should prevent metadata exceeding max length", () => {
    contract.addAuthorizedLogger(accounts.deployer, accounts.logger);

    const longMetadata = "a".repeat(1001);
    const logResult = contract.logNewRoute(
      accounts.logger,
      mockGeoHash,
      "Valid desc",
      longMetadata
    );
    expect(logResult).toEqual({ ok: false, value: 112 });
  });
});