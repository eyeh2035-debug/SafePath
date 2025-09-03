;; RouteLogger.clar: Core contract for immutably logging evacuation routes on Stacks blockchain

;; Constants for error codes
(define-constant ERR-UNAUTHORIZED (err u100)) ;; Caller not authorized
(define-constant ERR-INVALID-HASH (err u101)) ;; Invalid geo-hash provided
(define-constant ERR-DUPLICATE-ROUTE (err u102)) ;; Route already exists
(define-constant ERR-INVALID-DESCRIPTION (err u103)) ;; Description too long or invalid
(define-constant ERR-ROUTE-NOT-FOUND (err u104)) ;; Route not found in registry
(define-constant ERR-VERSION-MISMATCH (err u105)) ;; Version number incorrect
(define-constant ERR-PAUSED (err u106)) ;; Contract is paused
(define-constant ERR-INVALID-TAG (err u107)) ;; Invalid tag provided
(define-constant ERR-TOO-MANY-TAGS (err u108)) ;; Exceeded max tags limit
(define-constant ERR-INVALID-CATEGORY (err u109)) ;; Invalid category
(define-constant ERR-ALREADY-VERIFIED (err u110)) ;; Route already verified
(define-constant ERR-INVALID-VERIFIER (err u111)) ;; Invalid verifier
(define-constant ERR-METADATA_TOO_LONG (err u112)) ;; Metadata exceeds length

;; Constants for limits
(define-constant MAX_DESCRIPTION_LEN u500) ;; Max length for description
(define-constant MAX_TAGS u10) ;; Max number of tags per route
(define-constant MAX_TAG_LEN u50) ;; Max length per tag
(define-constant MAX_CATEGORY_LEN u100) ;; Max length for category
(define-constant MAX_METADATA_LEN u1000) ;; Max length for additional metadata

;; Data maps for storing routes and metadata
(define-map Routes
  { route-id: uint } ;; Unique incremental ID for each route
  {
    creator: principal, ;; Principal who logged the route
    geo-hash: (buff 32), ;; Hashed geolocation data (e.g., SHA-256 of coordinates)
    description: (string-utf8 500), ;; Detailed description of the route
    timestamp: uint, ;; Block height when logged
    active: bool, ;; Whether the route is currently active
    version: uint, ;; Current version number
    metadata: (string-utf8 1000) ;; Additional JSON-like metadata (e.g., hazards, capacity)
  }
)

(define-map RouteVersions
  { route-id: uint, version: uint } ;; Key for version history
  {
    geo-hash: (buff 32), ;; Updated geo-hash
    description: (string-utf8 500), ;; Updated description
    timestamp: uint, ;; Update timestamp
    updater: principal, ;; Who made the update
    notes: (string-utf8 200) ;; Notes on the changes
  }
)

(define-map RouteCategories
  { route-id: uint }
  {
    category: (string-utf8 100), ;; e.g., "urban", "rural", "mountain"
    tags: (list 10 (string-utf8 50)) ;; Tags for searchability, e.g., "safe", "evacuation", "conflict-zone"
  }
)

(define-map RouteVerifications
  { route-id: uint }
  {
    verifiers: (list 20 principal), ;; List of principals who verified the route
    verification-count: uint, ;; Number of verifications
    last-verified: uint ;; Last verification timestamp
  }
)

(define-map AuthorizedLoggers
  { principal: principal }
  { authorized: bool, added-at: uint } ;; Map of authorized loggers
)

;; Contract state variables
(define-data-var contract-paused bool false) ;; Pause for maintenance
(define-data-var contract-admin principal tx-sender) ;; Admin principal
(define-data-var route-counter uint u0) ;; Incremental counter for route IDs

;; Traits for interoperability (e.g., with AccessControl.clar)
(define-trait access-control-trait 
  ((is-authorized (principal) (response bool uint)))
)

;; Private functions
(define-private (increment-route-counter) 
  (let
    ((new-count (+ (var-get route-counter) u1)))
    (var-set route-counter new-count)
    new-count
  )
)

(define-private (validate-geo-hash (hash (buff 32)))
  (if (is-eq (len hash) u32)
    (ok true)
    ERR-INVALID-HASH
  )
)

(define-private (validate-description (desc (string-utf8 500)))
  (if (<= (len desc) MAX_DESCRIPTION_LEN)
    (ok true)
    ERR-INVALID-DESCRIPTION
  )
)

(define-private (validate-metadata (meta (string-utf8 1000)))
  (if (<= (len meta) MAX_METADATA_LEN)
    (ok true)
    ERR-METADATA_TOO_LONG
  )
)

(define-private (validate-tags (tags (list 10 (string-utf8 50))))
  (if (> (len tags) MAX_TAGS)
    ERR-TOO-MANY-TAGS
    (fold validate-single-tag tags (ok true))
  )
)

(define-private (validate-single-tag (tag (string-utf8 50)) (prev (response bool uint)))
  (match prev
    ok-value (if (<= (len tag) MAX_TAG_LEN) (ok true) ERR-INVALID-TAG)
    err-value err-value
  )
)

(define-private (validate-category (cat (string-utf8 100)))
  (if (<= (len cat) MAX_CATEGORY_LEN)
    (ok true)
    ERR-INVALID-CATEGORY
  )
)

(define-private (is-admin (caller principal))
  (is-eq caller (var-get contract-admin))
)

(define-private (is-authorized-logger (caller principal))
  (match (map-get? AuthorizedLoggers { principal: caller })
    entry (get authorized entry)
    false
  )
)

;; Public functions

(define-public (pause-contract)
  (if (is-admin tx-sender)
    (begin
      (var-set contract-paused true)
      (ok true)
    )
    ERR-UNAUTHORIZED
  )
)

(define-public (unpause-contract)
  (if (is-admin tx-sender)
    (begin
      (var-set contract-paused false)
      (ok true)
    )
    ERR-UNAUTHORIZED
  )
)

(define-public (add-authorized-logger (logger principal))
  (if (is-admin tx-sender)
    (begin
      (map-set AuthorizedLoggers { principal: logger } { authorized: true, added-at: block-height })
      (ok true)
    )
    ERR-UNAUTHORIZED
  )
)

(define-public (remove-authorized-logger (logger principal))
  (if (is-admin tx-sender)
    (begin
      (map-set AuthorizedLoggers { principal: logger } { authorized: false, added-at: block-height })
      (ok true)
    )
    ERR-UNAUTHORIZED
  )
)

(define-public (log-new-route (geo-hash (buff 32)) (description (string-utf8 500)) (metadata (string-utf8 1000)))
  (let
    ((caller tx-sender)
     (route-id (increment-route-counter)))
    (if (var-get contract-paused)
      ERR-PAUSED
      (if (or (is-admin caller) (is-authorized-logger caller))
        (begin
          (try! (validate-geo-hash geo-hash))
          (try! (validate-description description))
          (try! (validate-metadata metadata))
          (map-set Routes
            { route-id: route-id }
            {
              creator: caller,
              geo-hash: geo-hash,
              description: description,
              timestamp: block-height,
              active: true,
              version: u1,
              metadata: metadata
            }
          )
          (print { event: "new-route-logged", route-id: route-id, creator: caller, timestamp: block-height })
          (ok route-id)
        )
        ERR-UNAUTHORIZED
      )
    )
  )
)

(define-public (update-route-version (route-id uint) (new-geo-hash (buff 32)) (new-description (string-utf8 500)) (notes (string-utf8 200)))
  (let
    (
      (caller tx-sender)
      (current-route (map-get? Routes { route-id: route-id }))
    )
    (match current-route
      route
      (if (var-get contract-paused)
        ERR-PAUSED
        (if (is-eq (get creator route) caller)
          (let
            (
              (current-version (get version route))
              (new-version (+ current-version u1))
            )
            (try! (validate-geo-hash new-geo-hash))
            (try! (validate-description new-description))
            (map-set RouteVersions
              { route-id: route-id, version: new-version }
              {
                geo-hash: new-geo-hash,
                description: new-description,
                timestamp: block-height,
                updater: caller,
                notes: notes
              }
            )
            (map-set Routes
              { route-id: route-id }
              (merge route
                {
                  geo-hash: new-geo-hash,
                  description: new-description,
                  timestamp: block-height,
                  version: new-version
                }
              )
            )
            (print { event: "route-updated", route-id: route-id, version: new-version, updater: caller })
            (ok new-version)
          )
          ERR-UNAUTHORIZED
        )
      )
      ERR-ROUTE-NOT-FOUND
    )
  )
)

(define-public (add-route-category (route-id uint) (category (string-utf8 100)) (tags (list 10 (string-utf8 50))))
  (let
    (
      (caller tx-sender)
      (current-route (map-get? Routes { route-id: route-id }))
    )
    (match current-route
      route
      (if (is-eq (get creator route) caller)
        (try! (validate-category category))
        (try! (validate-tags tags))
        (map-set RouteCategories
          { route-id: route-id }
          { category: category, tags: tags }
        )
        (ok true)
        ERR-UNAUTHORIZED
      )
      ERR-ROUTE-NOT-FOUND
    )
  )
)

(define-public (verify-route (route-id uint))
  (let
    (
      (caller tx-sender)
      (current-verifications (default-to { verifiers: (list), verification-count: u0, last-verified: u0 } (map-get? RouteVerifications { route-id: route-id })))
      (verifiers-list (get verifiers current-verifications))
    )
    (if (is-some (index-of verifiers-list caller))
      ERR-ALREADY-VERIFIED
      (let
        (
          (new-verifiers (unwrap-panic (as-max-len? (append verifiers-list caller) u20)))
          (new-count (+ (get verification-count current-verifications) u1))
        )
        (map-set RouteVerifications
          { route-id: route-id }
          {
            verifiers: new-verifiers,
            verification-count: new-count,
            last-verified: block-height
          }
        )
        (print { event: "route-verified", route-id: route-id, verifier: caller, count: new-count })
        (ok true)
      )
    )
  )
)

(define-public (deactivate-route (route-id uint))
  (let
    (
      (caller tx-sender)
      (current-route (map-get? Routes { route-id: route-id }))
    )
    (match current-route
      route
      (if (or (is-admin caller) (is-eq (get creator route) caller))
        (begin
          (map-set Routes
            { route-id: route-id }
            (merge route { active: false })
          )
          (print { event: "route-deactivated", route-id: route-id, deactivator: caller })
          (ok true)
        )
        ERR-UNAUTHORIZED
      )
      ERR-ROUTE-NOT-FOUND
    )
  )
)

;; Read-only functions

(define-read-only (get-route-details (route-id uint))
  (map-get? Routes { route-id: route-id })
)

(define-read-only (get-route-version (route-id uint) (version uint))
  (map-get? RouteVersions { route-id: route-id, version: version })
)

(define-read-only (get-route-category (route-id uint))
  (map-get? RouteCategories { route-id: route-id })
)

(define-read-only (get-route-verifications (route-id uint))
  (map-get? RouteVerifications { route-id: route-id })
)

(define-read-only (is-route-active (route-id uint))
  (match (map-get? Routes { route-id: route-id })
    route (get active route)
    false
  )
)

(define-read-only (get-next-route-id)
  (+ (var-get route-counter) u1)
)

(define-read-only (is-logger-authorized (logger principal))
  (default-to false (get authorized (map-get? AuthorizedLoggers { principal: logger })))
)

(define-read-only (get-contract-paused)
  (var-get contract-paused)
)

(define-read-only (get-contract-admin)
  (var-get contract-admin)
)