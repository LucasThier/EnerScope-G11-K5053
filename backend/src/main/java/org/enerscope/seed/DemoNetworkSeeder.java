package org.enerscope.seed;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.JsonNode;
import org.enerscope.logging.AppLogger;
import org.enerscope.node.dto.BaseNodeDTO;
import org.enerscope.node.dto.ConnectionDTO;
import org.enerscope.node.model.BaseNode;
import org.enerscope.organization.dto.CreateOrganizationRequestDTO;
import org.enerscope.organization.dto.OrganizationDTO;
import org.enerscope.organization.model.Organization;
import org.enerscope.organization.repository.OrganizationRepository;
import org.enerscope.organization.service.OrganizationService;
import org.enerscope.project.dto.CreateProjectRequestDTO;
import org.enerscope.project.model.Project;
import org.enerscope.project.repository.ProjectRepository;
import org.enerscope.project.service.ProjectService;
import org.enerscope.session.model.Session;
import org.enerscope.user.model.User;
import org.enerscope.user.repository.UserRepository;
import org.enerscope.version.dto.VersionDTO;
import org.enerscope.version.model.Version;
import org.enerscope.version.service.VersionService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Loads a demo value-chain network (organization, project, root version, 13 nodes with their real-world
 * coordinates and 12 connections) on startup, so the editor, the map and the globe have something to show on a
 * fresh local database.
 *
 * <p><b>Off by default.</b> It runs only when {@code app.seed.demo-network.enabled=true}
 * ({@code SEED_DEMO_NETWORK=true}); {@code backend/.env.example} turns it on for local work, production never
 * sets it and the deploy refuses a {@code BACKEND_ENV} that does. The bean is not even created otherwise.</p>
 *
 * <p>Everything goes through the same services the HTTP API uses (so vertical and role checks, the default
 * scenario of the version and the connection rules all apply). Those services need the caller's {@link Session};
 * a JWT session is stateless and in-memory, so the seeder builds one for the platform admin that
 * {@link AdminSeeder} guarantees and removes it when done.</p>
 *
 * <p>Idempotent: if the demo project already exists in the demo organization nothing is created. The network
 * lives in {@code seed/demo-network.json}; the names carry the {@code Demo - } prefix used by
 * {@code docs/examples/seed-local-demo.mjs}, which therefore finds this data instead of duplicating it.</p>
 */
@Component
@Order(2) // after AdminSeeder (@Order(1)), which creates the account this seeder acts as
@ConditionalOnProperty(name = "app.seed.demo-network.enabled", havingValue = "true")
public class DemoNetworkSeeder implements CommandLineRunner {

    static final String RESOURCE = "seed/demo-network.json";

    private final UserRepository userRepository;
    private final OrganizationRepository organizationRepository;
    private final OrganizationService organizationService;
    private final ProjectRepository projectRepository;
    private final ProjectService projectService;
    private final VersionService versionService;
    private final ObjectMapper objectMapper;
    private final AppLogger logger;
    private final String adminMail;

    public DemoNetworkSeeder(UserRepository userRepository,
                             OrganizationRepository organizationRepository,
                             OrganizationService organizationService,
                             ProjectRepository projectRepository,
                             ProjectService projectService,
                             VersionService versionService,
                             ObjectMapper objectMapper,
                             AppLogger logger,
                             @Value("${app.admin.mail:admin@enerscope.org}") String adminMail) {
        this.userRepository = userRepository;
        this.organizationRepository = organizationRepository;
        this.organizationService = organizationService;
        this.projectRepository = projectRepository;
        this.projectService = projectService;
        this.versionService = versionService;
        this.objectMapper = objectMapper;
        this.logger = logger;
        this.adminMail = adminMail;
    }

    @Override
    public void run(String... args) {
        SecurityContext previous = SecurityContextHolder.getContext();
        try {
            User admin = userRepository.findByMailIgnoreCase(adminMail).orElse(null);
            if (admin == null) {
                logger.warn("Demo network not seeded: admin user {} does not exist", adminMail);
                return;
            }
            actAs(admin);
            seed(admin, readDefinition());
        } catch (Exception e) {
            // A demo convenience must never keep the API from starting.
            logger.error("Demo network could not be seeded; the application keeps starting without it. "
                    + "If a half-created project named like the demo one exists, deactivate it and restart", e);
        } finally {
            SecurityContextHolder.setContext(previous);
        }
    }

    private void seed(User admin, JsonNode definition) {
        String organizationName = definition.path("organization").asText();
        String projectName = definition.path("project").asText();

        OrganizationDTO existingOrganization = organizationRepository.findSummaries().stream()
                .filter(o -> o.name().equals(organizationName))
                .findFirst().orElse(null);
        UUID organizationId;
        if (existingOrganization == null) {
            Organization created = organizationService.createOrganization(new CreateOrganizationRequestDTO(organizationName));
            organizationId = created.getId();
        } else if (!existingOrganization.active()) {
            logger.warn("Demo network not seeded: organization {} exists but is inactive", organizationName);
            return;
        } else {
            organizationId = existingOrganization.id();
        }

        boolean projectExists = projectRepository.findSummaries(admin.getId(), organizationId).stream()
                .anyMatch(p -> p.name().equals(projectName));
        if (projectExists) {
            logger.info("Demo network already present (project {}), skipping seed", projectName);
            return;
        }

        Project project = projectService.createProject(new CreateProjectRequestDTO(
                projectName, "Demo value chain: Neuquén basin to the Golfo San Matías.", organizationId));
        VersionDTO versionRequest = new VersionDTO();
        versionRequest.setName(definition.path("version").asText());
        Version version = projectService.saveVersion(project.getId(), versionRequest);

        Map<String, UUID> nodeIdsByName = new HashMap<>();
        for (JsonNode node : definition.path("nodes")) {
            BaseNodeDTO dto = toNodeDto(definition.path("common"), node);
            BaseNode saved = versionService.addNodeToVersion(version.getId(), dto);
            nodeIdsByName.put(dto.getName(), saved.getId());
        }
        int connections = 0;
        for (JsonNode pair : definition.path("connections")) {
            ConnectionDTO connection = new ConnectionDTO();
            connection.setFromNodeId(requireNode(nodeIdsByName, pair.path(0).asText()));
            connection.setToNodeId(requireNode(nodeIdsByName, pair.path(1).asText()));
            versionService.addConnectionToVersion(version.getId(), connection);
            connections++;
        }
        logger.info("Seeded demo network: project {} / version {} with {} nodes and {} connections",
                projectName, version.getName(), nodeIdsByName.size(), connections);
    }

    /** A node body is the shared defaults ({@code common}) overridden by the node's own fields. */
    private BaseNodeDTO toNodeDto(JsonNode common, JsonNode node) {
        try {
            ObjectNode body = common.deepCopy();
            body.setAll((ObjectNode) node);
            return objectMapper.treeToValue(body, BaseNodeDTO.class);
        } catch (IOException e) {
            throw new IllegalStateException("Invalid node in " + RESOURCE + ": " + node.path("name").asText(), e);
        }
    }

    private static UUID requireNode(Map<String, UUID> ids, String name) {
        UUID id = ids.get(name);
        if (id == null) {
            throw new IllegalStateException("Connection in " + RESOURCE + " refers to an unknown node: " + name);
        }
        return id;
    }

    private JsonNode readDefinition() throws IOException {
        try (InputStream in = new ClassPathResource(RESOURCE).getInputStream()) {
            return objectMapper.readTree(in);
        }
    }

    private static void actAs(User admin) {
        Session session = new Session("seed-" + UUID.randomUUID(), admin, Instant.now().plus(5, ChronoUnit.MINUTES));
        var authentication = new UsernamePasswordAuthenticationToken(
                admin, null, List.of(new SimpleGrantedAuthority("ROLE_" + admin.getPlatformRole().name())));
        authentication.setDetails(session);
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
    }
}
