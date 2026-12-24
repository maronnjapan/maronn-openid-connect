## InMemoryDeviceAuthorizationStore.evictExpired

Drop records whose lifetime passed long enough ago that no device is still
polling them, so an idle store cannot grow unbounded. The grace period keeps
expired_token answerable for one more TTL after expiry.
