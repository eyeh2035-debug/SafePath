# 🚨 SafePath: Immutable Evacuation Route Logger

Welcome to SafePath, a Web3 project built on the Stacks blockchain using Clarity smart contracts! This solution addresses a critical real-world problem in conflict zones and disaster areas: unreliable or tampered evacuation information. By logging evacuation routes immutably on the blockchain, trusted authorities can provide verifiable paths that locals can access via mobile apps for safe navigation. No more misinformation—everything is timestamped, auditable, and tamper-proof.

## ✨ Features

🔒 Immutable logging of evacuation routes with timestamps and hashes  
📍 Geolocation-based route storage (using hashed coordinates for privacy)  
✅ Real-time verification by locals via apps  
🛡️ Role-based access for authorities, verifiers, and community contributors  
🚨 Emergency alerts and route updates (appended as new immutable entries)  
📊 Audit trails for all changes and verifications  
💰 Incentive tokens for community reporters who submit verified updates  
🌐 Integration with mobile apps for offline-capable verification  

## 🛠 How It Works

SafePath uses 8 modular Clarity smart contracts to ensure security, scalability, and functionality. Each contract handles a specific aspect, allowing for composability and easy upgrades. Here's a high-level overview:

### Core Smart Contracts
1. **UserRegistry.clar**: Manages user registration and roles (e.g., authorities, verifiers, locals). Stores principal addresses and assigns permissions.  
2. **RouteLogger.clar**: Allows authorized users to log new evacuation routes, including hashed geodata, descriptions, and timestamps. Emits events for new logs.  
3. **RouteUpdater.clar**: Handles updates by appending new versions of routes (immutable—old versions remain for audit). Requires multi-signature approval from authorities.  
4. **VerificationEngine.clar**: Enables anyone to verify a route's authenticity by checking hashes and timestamps against the blockchain. Returns proof-of-existence.  
5. **AccessControl.clar**: Enforces role-based permissions across contracts (e.g., only authorities can log routes). Uses traits for interoperability.  
6. **AuditTrail.clar**: Logs all interactions (registrations, logs, updates, verifications) in an immutable ledger for transparency and compliance.  
7. **IncentiveToken.clar**: A fungible token (SIP-010 compliant) to reward community contributors for submitting verifiable route updates (e.g., reporting blockages).  
8. **NotificationHub.clar**: Manages push notifications and alerts for subscribed users when routes change, integrated with off-chain apps via events.

### For Authorities (e.g., NGOs or Governments)
- Register via UserRegistry with proof of identity (off-chain verified).  
- Use RouteLogger to submit a new route: Provide a JSON-like structure with route details (e.g., start/end points, hazards), hashed for privacy.  
- For changes (e.g., a roadblock), call RouteUpdater to append an update—requires verification from at least two authorities.  
- Monitor audits via AuditTrail to ensure accountability.

Boom! The route is now immutably logged and verifiable worldwide.

### For Locals and Verifiers
- Register as a verifier or local user in UserRegistry (no special permissions needed).  
- Query a route using VerificationEngine: Input a route ID or hash, get back timestamp, creator, and integrity proof.  
- Subscribe to alerts via NotificationHub for real-time updates on nearby routes.  
- If you're a community contributor, submit updates and earn tokens via IncentiveToken after verification.  
- Use a companion mobile app (built with Stacks.js) to scan QR codes or fetch data offline, verifying against the blockchain.

That's it! Safe navigation powered by blockchain trust—no central authority can alter history.

## 📚 Tech Stack
- **Blockchain**: Stacks (for Bitcoin-secured smart contracts)  
- **Language**: Clarity (secure, decidable, and non-Turing-complete for safety)  
- **Off-Chain**: Mobile apps with Stacks.js for wallet integration and route visualization (e.g., using maps APIs).  
- **Deployment**: Deploy contracts via Clarinet for testing, then to Stacks mainnet.

## 🚀 Getting Started
1. Install Clarinet: `cargo install clarinet`.  
2. Clone the repo and run `clarinet test` to verify contracts.  
3. Deploy to testnet and integrate with a frontend app.  

Protect lives with immutable data—let's build a safer world! If you have questions, dive into the contracts folder for code details.