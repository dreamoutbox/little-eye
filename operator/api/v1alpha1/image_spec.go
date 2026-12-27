package v1alpha1

import corev1 "k8s.io/api/core/v1"

// ImageSpec configures a container image reference and pull policy.
type ImageSpec struct {
	// Repository is the container image repository without tag.
	// +optional
	Repository string `json:"repository,omitempty"`

	// Tag is the container image tag.
	// +optional
	Tag string `json:"tag,omitempty"`

	// PullPolicy controls when Kubernetes pulls the image.
	// +optional
	PullPolicy corev1.PullPolicy `json:"pullPolicy,omitempty"`
}

// ResolveRef returns "<repository>:<tag>" using defaultRepo and defaultTag when unset.
//
// Parameters:
//   - defaultRepo: fallback repository when ImageSpec.Repository is empty.
//   - defaultTag: fallback tag when ImageSpec.Tag is empty.
//
// Example:
//
//	ref := spec.Image.ResolveRef("little-eye/api-server", "local")
func (i ImageSpec) ResolveRef(defaultRepo string, defaultTag string) string {
	repo := i.Repository
	if repo == "" {
		repo = defaultRepo
	}
	tag := i.Tag
	if tag == "" {
		tag = defaultTag
	}
	return repo + ":" + tag
}

// ResolvePullPolicy returns the configured pull policy or PullIfNotPresent when unset.
//
// Example:
//
//	policy := spec.Image.ResolvePullPolicy()
func (i ImageSpec) ResolvePullPolicy() corev1.PullPolicy {
	if i.PullPolicy != "" {
		return i.PullPolicy
	}
	return corev1.PullIfNotPresent
}
