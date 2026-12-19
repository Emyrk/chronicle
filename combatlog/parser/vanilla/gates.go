package vanilla

import "strings"

// Fast literal gates: cheap pre-checks of literals that MUST appear in a line
// for the corresponding regex to match. A gate returning false means the regex
// cannot match, so the matcher can be skipped without running its regex.
// Gates must be strictly NECESSARY conditions of the regex they guard: a line
// missing a gated literal can never match the guarded regex, so skipping it
// never changes which matcher accepts a line.

func containsAll(s string, subs ...string) bool {
	for _, sub := range subs {
		if !strings.Contains(s, sub) {
			return false
		}
	}
	return true
}

func containsAny(s string, subs ...string) bool {
	for _, sub := range subs {
		if strings.Contains(s, sub) {
			return true
		}
	}
	return false
}
